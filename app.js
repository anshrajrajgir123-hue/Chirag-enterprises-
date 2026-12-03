require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const compression = require('compression');
const nodemailer = require('nodemailer');
const { body, validationResult } = require('express-validator');
const fs = require('node:fs');
const path = require('node:path');

const app = express();
const port = Number(process.env.PORT) || 3000;
const hostBind = process.env.HOST || '0.0.0.0';
const publicDir = path.join(__dirname, 'public');
const startedAt = new Date().toISOString();

app.set('trust proxy', 1);

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// 1. Canonical Host & HTTPS Redirect
app.use((req, res, next) => {
  const host = (req.headers.host || '').split(':')[0];
  const isLocal = host === 'localhost' || host === '127.0.0.1';
  if (isLocal) return next();

  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const preferredHost = (process.env.PREFERRED_HOST || 'chiragent.in')
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');

  if (host !== preferredHost || !isHttps) {
    return res.redirect(301, `https://${preferredHost}${req.originalUrl}`);
  }
  next();
});

// 2. Serve sitemap.xml directly with proper XML headers
app.get('/sitemap.xml', (req, res) => {
  const rootSitemap = path.join(__dirname, 'sitemap.xml');
  const publicSitemap = path.join(publicDir, 'sitemap.xml');
  const filePath = fs.existsSync(rootSitemap) ? rootSitemap : publicSitemap;

  if (fs.existsSync(filePath)) {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.sendFile(filePath);
  }
  return res.status(404).send('Sitemap not found');
});

// 3. Serve robots.txt cleanly
app.get('/robots.txt', (req, res) => {
  res.type('text/plain');
  res.send('User-agent: *\nAllow: /\nSitemap: https://chiragent.in/sitemap.xml');
});

// 4. Security headers & compression
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false
  })
);
app.use(compression());

// 5. CORS configuration
const envOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowedOrigins = new Set([
  'http://127.0.0.1:3000',
  'http://localhost:3000',
  'https://chiragent.in',
  'https://www.chiragent.in',
  ...envOrigins
]);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) {
        return callback(null, true);
      }
      console.warn('Blocked CORS origin:', origin);
      return callback(new Error('Not allowed by CORS'));
    },
    methods: ['GET', 'POST', 'OPTIONS']
  })
);

// 6. Body parsers & Express v5-safe NoSQL injection sanitizer
function sanitizePayloadInPlace(value) {
  if (Array.isArray(value)) {
    value.forEach(sanitizePayloadInPlace);
    return value;
  }

  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (key.startsWith('$') || key.includes('.')) {
        delete value[key];
      } else {
        sanitizePayloadInPlace(value[key]);
      }
    }
  }

  return value;
}

app.use(express.json({ limit: '20kb' }));
app.use(express.urlencoded({ extended: true, limit: '20kb' }));

app.use((req, res, next) => {
  if (req.body && typeof req.body === 'object') {
    sanitizePayloadInPlace(req.body);
  }
  if (req.params && typeof req.params === 'object') {
    sanitizePayloadInPlace(req.params);
  }
  if (req.query && typeof req.query === 'object') {
    sanitizePayloadInPlace(req.query);
  }
  next();
});

// 7. Rate limiter for /api routes
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many requests. Please try again after 15 minutes.' }
});
app.use('/api/', apiLimiter);

// 8. Mongoose schema & MongoDB Atlas connection
const inquirySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  company: { type: String, trim: true, maxlength: 120, default: '' },
  phone: { type: String, trim: true, maxlength: 25, default: '' },
  email: { type: String, trim: true, lowercase: true, index: true, default: '' },
  product: { type: String, trim: true, maxlength: 160, default: '' },
  message: { type: String, required: true, trim: true, maxlength: 1500 },
  createdAt: { type: Date, default: Date.now, index: true }
});

const Inquiry = mongoose.models.Inquiry || mongoose.model('Inquiry', inquirySchema);

async function connectMongoWithRetry() {
  if (!process.env.MONGO_URI) {
    console.log('MONGO_URI not set yet — running without database save');
    return;
  }

  try {
    await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 15000,
      family: 4
    });
    console.log('MongoDB Atlas connected successfully');
  } catch (err) {
    console.error('MongoDB connection error:', err.name, err.code || '', err.message);
    setTimeout(connectMongoWithRetry, 10000);
  }
}

connectMongoWithRetry();

// 9. Nodemailer Hostinger SMTP transporter
const smtpHost = process.env.SMTP_HOST || 'smtp.hostinger.com';
const smtpPort = Number(process.env.SMTP_PORT) || 465;
const smtpUser = process.env.SMTP_USER || 'info@chiragent.in';
const smtpPass = process.env.SMTP_PASS || '';
const inquiryTo = process.env.INQUIRY_TO || 'info@chiragent.in';

const mailTransporter = nodemailer.createTransport({
  host: smtpHost,
  port: smtpPort,
  secure: smtpPort === 465,
  auth: {
    user: smtpUser,
    pass: smtpPass
  },
  tls: {
    rejectUnauthorized: false
  }
});

async function sendInquiryEmail(payload) {
  const safeMessageText = String(payload.message)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

  const textBody = [
    'New Website Inquiry — Chirag Enterprises',
    '-----------------------------------------',
    `Name: ${payload.name}`,
    `Company: ${payload.company || 'Not provided'}`,
    `Phone: ${payload.phone || 'Not provided'}`,
    `Email: ${payload.email || 'Not provided'}`,
    `Product Interest: ${payload.product || 'Not provided'}`,
    '',
    'Message / Requirement:',
    safeMessageText
  ].join('\n');

  const htmlBody = `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#111">
      <h2 style="margin-bottom:12px">New Website Inquiry — Chirag Enterprises</h2>
      <table cellpadding="8" cellspacing="0" border="1" style="border-collapse:collapse;border-color:#ddd;min-width:320px">
        <tr><td><strong>Name</strong></td><td>${escapeHtml(payload.name)}</td></tr>
        <tr><td><strong>Company</strong></td><td>${escapeHtml(payload.company || 'Not provided')}</td></tr>
        <tr><td><strong>Phone</strong></td><td>${escapeHtml(payload.phone || 'Not provided')}</td></tr>
        <tr><td><strong>Email</strong></td><td>${escapeHtml(payload.email || 'Not provided')}</td></tr>
        <tr><td><strong>Product Interest</strong></td><td>${escapeHtml(payload.product || 'Not provided')}</td></tr>
        <tr><td><strong>Message</strong></td><td>${escapeHtml(safeMessageText).replace(/\n/g, '<br>')}</td></tr>
      </table>
    </div>
  `;

  return mailTransporter.sendMail({
    from: `"Chirag Enterprises Website" <${smtpUser}>`,
    to: inquiryTo,
    replyTo: payload.email || smtpUser,
    subject: `New Inquiry from ${payload.name}${payload.company ? ` (${payload.company})` : ''}`,
    text: textBody,
    html: htmlBody
  });
}

// 10. Static files & page routes
const noStoreHtml = (res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
};

app.use(
  express.static(publicDir, {
    etag: true,
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) {
        noStoreHtml(res);
      } else {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      }
    }
  })
);

const pages = [
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/about', 'about.html'],
  ['/about.html', 'about.html'],
  ['/certifications', 'certifications.html'],
  ['/certifications.html', 'certifications.html'],
  ['/contact', 'contact.html'],
  ['/contact.html', 'contact.html'],
  ['/coupler-detail', 'coupler-detail.html'],
  ['/coupler-detail.html', 'coupler-detail.html'],
  ['/other-products', 'other-products.html'],
  ['/other-products.html', 'other-products.html'],
  ['/products', 'products.html'],
  ['/products.html', 'products.html'],
  ['/rebar-couplers', 'rebar-couplers.html'],
  ['/rebar-couplers.html', 'rebar-couplers.html']
];

for (const [route, file] of pages) {
  app.get(route, (req, res) => {
    noStoreHtml(res);
    res.sendFile(path.join(publicDir, file));
  });
}

// 11. Health, Version & Inquiry APIs
app.get('/api/health', (req, res) => {
  res.status(200).json({
    ok: true,
    status: 'healthy',
    dbConnected: mongoose.connection.readyState === 1
  });
});

// Explicit /logo.jpg handler — never cached, always reads fresh from disk
app.get('/logo.jpg', (req, res) => {
  const candidates = [
    path.join(publicDir, 'logo.jpg'),
    path.join(__dirname, 'logo.jpg'),
    path.join(publicDir, 'images', 'logo.jpg'),
    path.join(__dirname, 'images', 'logo.jpg')
  ];

  const found = candidates.find(
    (p) => fs.existsSync(p) && fs.statSync(p).isFile()
  );

  if (!found) {
    return res.status(404).send('logo.jpg not found');
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
  res.type('image/jpeg');
  return res.sendFile(found);
});

// Debug route to verify exact logo file & size on live server
app.get('/api/version', (req, res) => {
  const candidates = [
    path.join(publicDir, 'logo.jpg'),
    path.join(__dirname, 'logo.jpg'),
    path.join(publicDir, 'images', 'logo.jpg'),
    path.join(__dirname, 'images', 'logo.jpg')
  ];

  const found = candidates.find(
    (p) => fs.existsSync(p) && fs.statSync(p).isFile()
  );

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  return res.status(200).json({
    ok: true,
    startedAt,
    __dirname,
    publicDir,
    servedLogoPath: found || null,
    servedLogoBytes: found ? fs.statSync(found).size : 0,
    servedLogoMtime: found ? fs.statSync(found).mtime : null
  });
});

app.post(
  '/api/inquiry',
  [
    body('name').trim().notEmpty().withMessage('Name is required').isLength({ max: 100 }).escape(),
    body('company').optional({ checkFalsy: true }).trim().isLength({ max: 120 }).escape(),
    body('phone')
      .optional({ checkFalsy: true })
      .trim()
      .matches(/^[0-9+\-\s()]{7,20}$/)
      .withMessage('Valid phone number is required'),
    body('email').optional({ checkFalsy: true }).trim().isEmail().withMessage('Valid email is required').normalizeEmail(),
    body('product').optional({ checkFalsy: true }).trim().isLength({ max: 160 }).escape(),
    body('message').trim().notEmpty().withMessage('Message is required').isLength({ max: 1500 }).escape()
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ ok: false, error: errors.array()[0].msg, errors: errors.array() });
      }

      const payload = {
        name: req.body.name,
        company: req.body.company || '',
        phone: req.body.phone || '',
        email: req.body.email || '',
        product: req.body.product || '',
        message: req.body.message
      };

      let savedId = null;
      if (mongoose.connection.readyState === 1) {
        const saved = await Inquiry.create(payload);
        savedId = saved._id;
      }

      try {
        await sendInquiryEmail(payload);
      } catch (mailErr) {
        console.error('Inquiry email send failed:', mailErr);
        return res.status(502).json({
          ok: false,
          error: `Email error: ${mailErr.message}`
        });
      }

      return res.status(201).json({
        ok: true,
        ...(savedId ? { id: savedId } : {}),
        emailSent: true,
        message: 'Inquiry submitted and sent to info@chiragent.in.'
      });
    } catch (err) {
      next(err);
    }
  }
);

// 12. 404 & centralized error handler
app.use((req, res) => {
  res.status(404).json({ ok: false, error: 'Page not found' });
});

app.use((err, req, res, next) => {
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} ->`, err.message);
  res.status(err.status || 500).json({
    ok: false,
    error: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message
  });
});

app.listen(port, hostBind, () => {
  console.log(`Chirag Enterprises server running at http://127.0.0.1:${port}/`);
});
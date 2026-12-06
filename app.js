require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const compression = require('compression');
const nodemailer = require('nodemailer');
const { body, validationResult } = require('express-validator');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const app = express();
const port = Number(process.env.PORT) || 3000;
const hostBind = process.env.HOST || '0.0.0.0';
const publicDir = path.join(__dirname, 'public');
const startedAt = new Date().toISOString();

app.set('trust proxy', 1);
app.disable('x-powered-by'); // Completely hide Express signature

// =========================================================================
// SECURITY LAYER 1: ACTIVE INTRUSION PREVENTION & AUTO-IP BANNING (WAF)
// =========================================================================
const bannedIPs = new Map(); // IP -> banExpiryTimestamp
const strikeTracker = new Map(); // IP -> strikeCount
const BAN_DURATION_MS = 24 * 60 * 60 * 1000; // 24 Hours Auto-Ban

function getClientIp(req) {
  return (req.ip || req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
}

function banIp(ip, reason) {
  if (!ip || ip === '127.0.0.1' || ip === '::1') return;
  bannedIPs.set(ip, Date.now() + BAN_DURATION_MS);
  console.warn(`[SECURITY BAN] IP ${ip} banned for 24h. Reason: ${reason}`);
}

function recordStrike(ip, reason) {
  if (!ip || ip === '127.0.0.1' || ip === '::1') return;
  const strikes = (strikeTracker.get(ip) || 0) + 1;
  strikeTracker.set(ip, strikes);
  if (strikes >= 3) {
    banIp(ip, `3 security strikes (${reason})`);
    strikeTracker.delete(ip);
  }
}

// Cleanup expired bans every hour to prevent memory leak
setInterval(() => {
  const now = Date.now();
  for (const [ip, expiry] of bannedIPs.entries()) {
    if (now > expiry) bannedIPs.delete(ip);
  }
  strikeTracker.clear();
}, 60 * 60 * 1000).unref();

// Immediate Firewall Check
app.use((req, res, next) => {
  const ip = getClientIp(req);

  // 1. Drop banned IPs immediately
  const banExpiry = bannedIPs.get(ip);
  if (banExpiry) {
    if (Date.now() < banExpiry) {
      return res.status(403).end();
    }
    bannedIPs.delete(ip);
  }

  // 2. Block dangerous HTTP methods (TRACE, TRACK, CONNECT, PUT, DELETE, PATCH)
  if (!['GET', 'POST', 'HEAD', 'OPTIONS'].includes(req.method)) {
    banIp(ip, `Illegal HTTP method: ${req.method}`);
    return res.status(405).end();
  }

  // 3. Block known hacking/scanner tools via User-Agent
  const ua = req.headers['user-agent'] || '';
  const maliciousAgents = /(sqlmap|nikto|nmap|masscan|acunetix|nessus|openvas|dirbuster|gobuster|wfuzz|hydra|zgrab|python-requests|curl\/|wget\/)/i;
  if (maliciousAgents.test(ua)) {
    banIp(ip, `Scanner User-Agent: ${ua}`);
    return res.status(403).end();
  }

  // 4. Block exploit probes, path traversal, SQLi, XSS in URL
  let fullUrl = req.originalUrl || '';
  try {
    fullUrl = decodeURIComponent(fullUrl);
  } catch (_) {}
  const attackSignatures = /(\.\.|%2e%2e|\.env|\.git|wp-admin|wp-login|phpmyadmin|\.php|\.asp|\.jsp|\.exe|\.sh|\.bak|\.sql|<script|union\s+select|eval\(|base64_decode|etc\/passwd|cmd\.exe)/i;
  if (attackSignatures.test(fullUrl)) {
    banIp(ip, `Malicious URL probe: ${req.originalUrl}`);
    return res.status(403).end();
  }

  next();
});

// =========================================================================
// HELPERS
// =========================================================================
function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function findLogoFile() {
  const candidates = [
    path.join(publicDir, 'logo.jpg'),
    path.join(__dirname, 'logo.jpg'),
    path.join(publicDir, 'images', 'logo.jpg'),
    path.join(__dirname, 'images', 'logo.jpg')
  ];
  return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) || null;
}

// =========================================================================
// SECURITY LAYER 2: CANONICAL HOST & HTTPS ENFORCEMENT
// =========================================================================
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

// =========================================================================
// SEO ROUTES
// =========================================================================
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

app.get('/robots.txt', (req, res) => {
  res.type('text/plain');
  res.send('User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: https://chiragent.in/sitemap.xml');
});

// =========================================================================
// SECURITY LAYER 3: STRICT HELMET & BROWSER LOCKDOWN (3D THREE.JS ENABLED)
// =========================================================================
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          "'unsafe-eval'",
          'https://cdnjs.cloudflare.com',
          'https://cdn.jsdelivr.net',
          'https://unpkg.com'
        ],
        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://fonts.googleapis.com',
          'https://cdnjs.cloudflare.com',
          'https://cdn.jsdelivr.net'
        ],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        connectSrc: ["'self'", 'https://cdnjs.cloudflare.com', 'https://cdn.jsdelivr.net', 'https://unpkg.com'],
        workerSrc: ["'self'", 'blob:'],
        frameAncestors: ["'none'"], // Anti-Clickjacking (blocks iframe embedding)
        objectSrc: ["'none'"], // Blocks Flash/PDF malware embeds
        baseUri: ["'self'"],
        formAction: ["'self'"]
      }
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts: { maxAge: 63072000, includeSubDomains: true, preload: true } // 2-Year HSTS
  })
);

// Extra Permissions-Policy (blocks camera, mic, geolocation, payment hijacking)
app.use((req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  next();
});

app.use(compression());

// =========================================================================
// SECURITY LAYER 4: STRICT CORS & ANTI-CSRF ORIGIN GUARD
// =========================================================================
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
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type'],
    maxAge: 86400
  })
);

// Block any POST request that does NOT originate from chiragent.in (Anti-CSRF)
app.use('/api/', (req, res, next) => {
  if (req.method === 'POST') {
    const origin = req.headers.origin || '';
    const referer = req.headers.referer || '';
    const validOrigin = allowedOrigins.has(origin);
    const validReferer = [...allowedOrigins].some((allowed) => referer.startsWith(allowed));

    if (!validOrigin && !validReferer) {
      recordStrike(getClientIp(req), 'CSRF / Unauthorized API POST');
      return res.status(403).json({ ok: false, error: 'Unauthorized request source.' });
    }
  }
  next();
});

// =========================================================================
// SECURITY LAYER 5: PAYLOAD LIMITS, NoSQL, PROTOTYPE & HPP SANITIZER
// =========================================================================
function sanitizePayloadInPlace(value, depth = 0) {
  if (depth > 5) return null; // Prevent deeply nested JSON DoS crash
  if (Array.isArray(value)) {
    value.forEach((item) => sanitizePayloadInPlace(item, depth + 1));
    return value;
  }

  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (
        key.startsWith('$') ||
        key.includes('.') ||
        key === '__proto__' ||
        key === 'constructor' ||
        key === 'prototype'
      ) {
        delete value[key];
      } else {
        sanitizePayloadInPlace(value[key], depth + 1);
      }
    }
  }

  return value;
}

app.use(express.json({ limit: '10kb', strict: true }));
app.use(express.urlencoded({ extended: false, limit: '10kb' }));

app.use((req, res, next) => {
  if (req.body && typeof req.body === 'object') sanitizePayloadInPlace(req.body);
  if (req.params && typeof req.params === 'object') sanitizePayloadInPlace(req.params);
  if (req.query && typeof req.query === 'object') {
    sanitizePayloadInPlace(req.query);
    for (const key of Object.keys(req.query)) {
      if (Array.isArray(req.query[key])) {
        req.query[key] = req.query[key][req.query[key].length - 1];
      }
    }
  }
  next();
});

// =========================================================================
// SECURITY LAYER 6: 3-TIER RATE LIMITING (DDoS & SPAM SHIELD)
// =========================================================================
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    recordStrike(getClientIp(req), 'Global Rate Limit Exceeded');
    res.status(429).json({ ok: false, error: 'Too many requests. Please try again later.' });
  }
});
app.use(globalLimiter);

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many API requests. Please wait 15 minutes.' }
});
app.use('/api/', apiLimiter);

const inquiryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 4, // Max 4 inquiries per hour per IP
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    recordStrike(getClientIp(req), 'Inquiry Flood Attempt');
    res.status(429).json({ ok: false, error: 'Hourly inquiry limit reached. Please call us directly.' });
  }
});

// =========================================================================
// DATABASE CONNECTION (MONGODB ATLAS)
// =========================================================================
const inquirySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  company: { type: String, trim: true, maxlength: 120, default: '' },
  phone: { type: String, trim: true, maxlength: 25, default: '' },
  email: { type: String, trim: true, lowercase: true, index: true, default: '' },
  product: { type: String, trim: true, maxlength: 160, default: '' },
  message: { type: String, required: true, trim: true, maxlength: 1500 },
  ipHash: { type: String, trim: true, maxlength: 64, default: '' },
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

// =========================================================================
// EMAIL TRANSPORTER (HOSTINGER SMTP)
// =========================================================================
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
    minVersion: 'TLSv1.2',
    rejectUnauthorized: process.env.NODE_ENV === 'production'
  }
});

async function sendInquiryEmail(payload) {
  const safeMessageText = String(payload.message)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

  const cleanSubjectName = String(payload.name).replace(/[\r\n]/g, ' ').trim();
  const cleanSubjectCompany = String(payload.company || '').replace(/[\r\n]/g, ' ').trim();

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
    subject: `New Inquiry from ${cleanSubjectName}${cleanSubjectCompany ? ` (${cleanSubjectCompany})` : ''}`,
    text: textBody,
    html: htmlBody
  });
}

// =========================================================================
// STATIC ROUTES & LOGO
// =========================================================================
const noStoreHtml = (res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
};

app.get('/logo.jpg', (req, res) => {
  const found = findLogoFile();
  if (!found) return res.status(404).send('logo.jpg not found');
  noStoreHtml(res);
  res.type('image/jpeg');
  return res.sendFile(found);
});

app.use(
  express.static(publicDir, {
    dotfiles: 'deny',
    etag: false,
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) {
        noStoreHtml(res);
      } else {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate, max-age=0');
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

// =========================================================================
// API ENDPOINTS (WITH DUPLICATE SPAM HASH & HONEYPOT)
// =========================================================================
const recentSubmissionHashes = new Map(); // hash -> timestamp

app.get('/api/health', (req, res) => {
  res.status(200).json({
    ok: true,
    status: 'healthy',
    dbConnected: mongoose.connection.readyState === 1
  });
});

app.get('/api/version', (req, res) => {
  const found = findLogoFile();
  noStoreHtml(res);
  if (process.env.NODE_ENV === 'production') {
    return res.status(200).json({ ok: true, startedAt, logoAvailable: Boolean(found) });
  }
  return res.status(200).json({
    ok: true,
    startedAt,
    __dirname,
    publicDir,
    servedLogoPath: found,
    servedLogoBytes: found ? fs.statSync(found).size : 0,
    servedLogoMtime: found ? fs.statSync(found).mtime : null
  });
});

app.post(
  '/api/inquiry',
  inquiryLimiter,
  [
    // Honeypot trap: if bot fills hidden 'website' field, ban IP immediately
    body('website')
      .optional({ checkFalsy: true })
      .custom((val, { req }) => {
        if (val) {
          banIp(getClientIp(req), 'Honeypot Bot Triggered');
          throw new Error('Spam blocked');
        }
        return true;
      }),
    body('name').trim().notEmpty().withMessage('Name is required').isLength({ max: 100 }).escape(),
    body('company').optional({ checkFalsy: true }).trim().isLength({ max: 120 }).escape(),
    body('phone')
      .optional({ checkFalsy: true })
      .trim()
      .matches(/^[0-9+\-\s()]{7,20}$/)
      .withMessage('Valid phone number is required'),
    body('email').optional({ checkFalsy: true }).trim().isEmail().withMessage('Valid email is required').normalizeEmail(),
    body('product').optional({ checkFalsy: true }).trim().isLength({ max: 160 }).escape(),
    body('message')
      .trim()
      .notEmpty()
      .withMessage('Message is required')
      .isLength({ max: 1500 })
      .custom((val) => {
        if (/(https?:\/\/|www\.|<script|javascript:|data:text\/html|onerror=|onload=)/i.test(val)) {
          throw new Error('Links or scripts are not allowed in the message.');
        }
        return true;
      })
      .escape()
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ ok: false, error: errors.array()[0].msg, errors: errors.array() });
      }

      // Duplicate Replay Attack / Spam Protection (blocks identical message within 1 hour)
      const submissionFingerprint = crypto
        .createHash('sha256')
        .update(`${req.body.name}|${req.body.phone}|${req.body.email}|${req.body.message}`)
        .digest('hex');

      const lastSubmitted = recentSubmissionHashes.get(submissionFingerprint);
      if (lastSubmitted && Date.now() - lastSubmitted < 60 * 60 * 1000) {
        return res.status(429).json({ ok: false, error: 'Duplicate inquiry already received.' });
      }
      recentSubmissionHashes.set(submissionFingerprint, Date.now());

      const ipHash = crypto.createHash('sha256').update(getClientIp(req)).digest('hex').slice(0, 16);

      const payload = {
        name: req.body.name,
        company: req.body.company || '',
        phone: req.body.phone || '',
        email: req.body.email || '',
        product: req.body.product || '',
        message: req.body.message,
        ipHash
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
          error: process.env.NODE_ENV === 'production'
            ? 'Unable to send email right now. Please try again later.'
            : `Email error: ${mailErr.message}`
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

// =========================================================================
// 404 & CENTRALIZED ERROR HANDLER
// =========================================================================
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
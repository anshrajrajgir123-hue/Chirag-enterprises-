require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const compression = require('compression');
const { body, validationResult } = require('express-validator');
const path = require('node:path');

const app = express();
const port = Number(process.env.PORT) || 3000;
const hostBind = process.env.HOST || '0.0.0.0';
const publicDir = path.join(__dirname, 'public');

app.set('trust proxy', 1);
app.set('trust proxy', 1);

// 1. Canonical Host & HTTPS Redirect (Works even if NODE_ENV is not set)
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
  res.send(`User-agent: *\nAllow: /\nSitemap: https://chiragent.in/sitemap.xml`);
});

// 1. Production HTTPS & canonical host redirect (skip in non-production)
app.use((req, res, next) => {
  if (process.env.NODE_ENV !== 'production') return next();

  const host = (req.headers.host || '').split(':')[0];
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const preferredHost = (process.env.PREFERRED_HOST || 'chiragent.in')
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');

  if (!isHttps || host !== preferredHost) {
    return res.redirect(301, `https://${preferredHost}${req.originalUrl}`);
  }
  next();
});

// 2. Security headers & compression
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false
  })
);
app.use(compression());

// 3. Strict CORS configuration
const allowedOrigins = (
  process.env.ALLOWED_ORIGINS || 'http://127.0.0.1:3000,http://localhost:3000,https://chiragent.in,https://www.chiragent.in'
)
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    methods: ['GET', 'POST']
  })
);

// 4. Body parsers & Express v5-safe NoSQL injection sanitizer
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

// 5. Rate limiter for /api routes
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many requests. Please try again after 15 minutes.' }
});
app.use('/api/', apiLimiter);

// 6. Mongoose schema & MongoDB Atlas connection
const inquirySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  company: { type: String, trim: true, maxlength: 120, default: '' },
  phone: { type: String, trim: true, maxlength: 25, default: '' },
  email: { type: String, trim: true, lowercase: true, index: true, default: '' },
  message: { type: String, required: true, trim: true, maxlength: 1500 },
  createdAt: { type: Date, default: Date.now, index: true }
});

const Inquiry = mongoose.models.Inquiry || mongoose.model('Inquiry', inquirySchema);

if (process.env.MONGO_URI) {
  mongoose
    .connect(process.env.MONGO_URI)
    .then(() => console.log('MongoDB Atlas connected successfully'))
    .catch((err) => console.error('MongoDB connection error:', err.message));
} else {
  console.log('MONGO_URI not set yet in .env — running without database save');
}

// 7. Static files & page routes (no-store for HTML so updates show immediately)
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
        res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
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

// 8. Health & Inquiry APIs
app.get('/api/health', (req, res) => {
  res.status(200).json({
    ok: true,
    status: 'healthy',
    dbConnected: mongoose.connection.readyState === 1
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
    body('message').trim().notEmpty().withMessage('Message is required').isLength({ max: 1500 }).escape()
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ ok: false, errors: errors.array() });
      }

      const payload = {
        name: req.body.name,
        company: req.body.company || '',
        phone: req.body.phone || '',
        email: req.body.email || '',
        message: req.body.message
      };

      if (mongoose.connection.readyState === 1) {
        const saved = await Inquiry.create(payload);
        return res.status(201).json({
          ok: true,
          id: saved._id,
          message: 'Inquiry saved to database successfully.'
        });
      }

      console.log('Inquiry received (DB not connected):', payload);
      return res.status(201).json({
        ok: true,
        message: 'Inquiry received successfully.'
      });
    } catch (err) {
      next(err);
    }
  }
);

// 9. 404 fallback & centralized error handler
app.use((req, res) => {
  noStoreHtml(res);
  res.status(404).sendFile(path.join(publicDir, 'index.html'));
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
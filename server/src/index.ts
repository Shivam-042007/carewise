import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config, corsOrigins } from './config.js';
import { errorHandler, notFound } from './lib/http.js';
import { requireAuth } from './middleware/auth.js';
import { generalLimiter } from './middleware/limits.js';
import { conversationsRouter } from './routes/conversations.js';
import { meRouter } from './routes/me.js';
import { reportsRouter } from './routes/reports.js';

export const app = express();
app.set('trust proxy', 1); // Render/Railway sit behind a proxy
app.disable('x-powered-by');

// Local development: allow the Vite dev server on any localhost / 127.0.0.1 / LAN-style port,
// so the app never fails with a silent CORS error just because of how you opened it.
const devOrigin = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const originAllowed = (origin: string) => corsOrigins.includes(origin) || (config.NODE_ENV !== 'production' && devOrigin.test(origin));

if (config.NODE_ENV === 'development') {
  app.use((req, res, next) => {
    if (req.path === '/health' || req.method === 'OPTIONS') return next();
    const started = Date.now();
    res.on('finish', () => console.log(`${req.method} ${req.originalUrl} → ${res.statusCode} (${Date.now() - started} ms)`));
    next();
  });
}

app.use(helmet());
app.use(
  cors({
    origin(origin, cb) {
      // No Origin header = same-origin tools (curl, health checks).
      if (!origin || originAllowed(origin)) return cb(null, true);
      console.warn(`[cors] blocked origin ${origin}. Add it to CORS_ORIGINS in server/.env`);
      cb(null, false); // no CORS headers → the browser blocks it
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    maxAge: 86400,
  }),
);
app.use(express.json({ limit: '64kb' }));

app.get('/', (_req, res) => res.json({ name: 'carewise-api', ok: true }));
app.get('/health', (_req, res) => res.json({ ok: true }));

app.use('/api', requireAuth, generalLimiter);
app.use('/api/me', meRouter);
app.use('/api/conversations', conversationsRouter);
app.use('/api/reports', reportsRouter);

app.use(notFound);
app.use(errorHandler);

if (process.env.NODE_ENV !== 'test') {
  app.listen(config.PORT, () => {
    console.log(`Carewise API listening on http://localhost:${config.PORT}  (model=${config.GEMINI_MODEL}, bucket=${config.SUPABASE_STORAGE_BUCKET})`);
    console.log('Run "npm run check" any time to verify Supabase and Gemini are reachable.');
  });
}

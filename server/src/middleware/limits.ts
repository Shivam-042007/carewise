import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import type { Request } from 'express';

const key = (req: Request) => req.user?.uid ?? ipKeyGenerator(req.ip ?? '');

const make = (windowMs: number, limit: number, message: string) =>
  rateLimit({
    windowMs,
    limit,
    keyGenerator: key,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'rate_limited', message },
  });

export const generalLimiter = make(60_000, 120, 'Too many requests. Please slow down.');
export const chatLimiter = make(10 * 60_000, 40, 'You are sending messages very quickly. Please wait a few minutes.');
export const uploadLimiter = make(60 * 60_000, 15, 'Upload limit reached. Please try again in an hour.');

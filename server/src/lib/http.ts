import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export function notFound(_req: Request, res: Response) {
  res.status(404).json({ error: 'not_found', message: 'Route not found' });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (res.headersSent) return res.end();
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'invalid_request',
      message: 'Some fields are invalid',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.code ?? 'error', message: err.message });
  }
  const multerCode = (err as { code?: string } | null)?.code;
  if (multerCode === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'file_too_large', message: 'That image is too large. Try a smaller photo.' });
  }
  console.error('[unhandled]', err);
  res.status(500).json({ error: 'internal', message: 'Something went wrong on our side. Please try again.' });
}

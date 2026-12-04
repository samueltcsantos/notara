import type { Response } from 'express';

/** Envelope de erro único da API: { error: { code, message } }. */
export function apiError(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ error: { code, message } });
}

import { Request, Response } from 'express';

/** Business roles come from protect's fresh stored profile, never the request body. */
export function rejectObserverMutation(req: Request, res: Response): boolean {
  if ((req as any).user?.role !== 'super_admin') return false;
  res.status(403).json({ message: 'This account has observation-only access.', code: 'OBSERVATION_ONLY' });
  return true;
}

/** Credential self-service remains separate from organizational business writes. */
export function rejectObserverRequest(req: Request, res: Response): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method || 'GET')) return false;
  if (req.baseUrl === '/api/auth' && req.path === '/change-password' && req.method === 'POST') return false;
  return rejectObserverMutation(req, res);
}

import type { Request } from 'express';
import rateLimit from 'express-rate-limit';

// Current-request proof only, never a token/role cache or client-controlled field.
const verifiedSubjects = new WeakMap<Request, string>();

export function markAuthenticatedForRateLimit(request: Request, profileId: string) {
  verifiedSubjects.set(request, profileId);
}

export function createRequestLimits(options: { limit?: number; windowMs?: number } = {}) {
  const common = {
    windowMs: options.windowMs ?? 15 * 60 * 1000,
    limit: options.limit ?? (process.env.NODE_ENV === 'production' ? 100 : 1000),
    message: 'Too many requests, please try again after 15 minutes',
    standardHeaders: true,
    legacyHeaders: false,
  };
  const coarse = rateLimit({
    ...common,
    requestPropertyName: 'anonymousRateLimit',
    skipSuccessfulRequests: true,
    // Public/failed requests remain counted even when their HTTP status is 200.
    requestWasSuccessful: request => verifiedSubjects.has(request),
  });
  const authenticated = rateLimit({
    ...common,
    requestPropertyName: 'authenticatedRateLimit',
    keyGenerator: request => {
      const subject = verifiedSubjects.get(request);
      if (!subject) throw new Error('Authenticated request limit requires verified identity');
      return 'user:' + subject;
    },
  });
  return { coarse, authenticated };
}

const defaults = createRequestLimits();
export const coarseRequestLimiter = defaults.coarse;
export const authenticatedRequestLimiter = defaults.authenticated;

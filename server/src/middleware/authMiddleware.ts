// server/src/middleware/authMiddleware.ts
// Validates Supabase JWTs instead of custom JWTs.
// Fetches the user's profile from public.profiles after token validation.

import { Request, Response, NextFunction } from 'express';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { authenticatedRequestLimiter, markAuthenticatedForRateLimit } from '../lib/requestLimits';

/**
 * Middleware to protect routes.
 * Validates the Supabase JWT from the Authorization header.
 * Attaches the full profile to req.user if valid.
 */
export const protect = async (req: Request, res: Response, next: NextFunction) => {
  // Let preflight requests pass through without auth checks
  if (req.method === 'OPTIONS') return next();
  let token: string | undefined;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }

  try {
    const supabase = getSupabaseAdmin();

    // Validate the JWT against Supabase Auth
    const { data: { user: authUser }, error: authError } = await supabase.auth.getUser(token);

    if (authError || !authUser) {
      return res.status(401).json({ message: 'Not authorized, token failed' });
    }

    // Fetch full profile from public.profiles
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', authUser.id)
      .single();

    if (profileError || !profile) {
      return res.status(401).json({ message: 'Not authorized, user profile not found' });
    }

    // Attach profile to request (compatible shape — use 'id' everywhere, not '_id')
    // @ts-ignore
    req.user = profile;

    markAuthenticatedForRateLimit(req, profile.id);
    return authenticatedRequestLimiter(req, res, next);
  } catch (error) {
    console.error('Auth Middleware Error:', error);
    res.status(401).json({ message: 'Not authorized, token failed' });
  }
};

/**
 * Middleware to restrict access based on user roles.
 * @param roles - List of allowed roles (e.g. 'Head', 'HR')
 */
export const authorize = (...roles: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).user;
    
    // 🔥 EMERGENCY BYPASS FOR SUPER ADMIN EMAIL
    if (user?.email === 'admin@enactus.com') {
      console.log(`🔓 Super Admin Bypass Triggered for: ${user.email}`);
      return next();
    }

    console.log(`🔐 Auth Check: User=${user?.email}, Role=${user?.role}, RequiredRoles=[${roles}]`);

    const isSuperAdmin = user?.role === 'super_admin';
    const isHRDepartment = user?.department === 'HR';
    const isAllowedRole = roles.includes(user?.role || '');
    
    // Allow if role is super_admin OR matches OR if user is in HR and 'HR' role is allowed
    const isAuthorized = isSuperAdmin || isAllowedRole || (isHRDepartment && roles.includes('HR'));

    if (!user || !isAuthorized) {
      console.warn(`🛑 403 FORBIDDEN: User=${user?.email}, Role=${user?.role}, Dept=${user?.department}, AllowedRoles=[${roles}]`);
      // @ts-ignore
      return res.status(403).json({ 
        message: `Forbidden: User role ${user?.role} is not authorized.`,
        debug: {
          role: user?.role,
          dept: user?.department,
          required: roles
        }
      });
    }
    next();
  };
};

/**
 * Middleware to restrict access to HR department ONLY.
 */
export const authorizeHROnly = (req: Request, res: Response, next: NextFunction) => {
  const user = (req as any).user;

  if (!user) {
    return res.status(401).json({ message: 'Not authorized, no user found' });
  }

  // 🔥 EMERGENCY BYPASS FOR SUPER ADMIN EMAIL
  if (user?.email === 'admin@enactus.com') {
    console.log(`🔓 Super Admin Bypass (HR Only) Triggered for: ${user.email}`);
    return next();
  }

  const isSuperAdmin = user?.role === 'super_admin';
  const isHRDepartment = user.department === 'HR';
  const isHRCoordinator = user.role === 'Member' && user.department === 'HR' && user.title?.startsWith('HR Coordinator');
  const isHRHead = (user.role === 'Head' || user.role === 'Vice Head') && user.department === 'HR';
  const isTeamLeader = user.department === 'HR' && user.position === 'Team Leader';

  if (isSuperAdmin || (isHRDepartment && (isHRHead || isHRCoordinator || isTeamLeader || user.role === 'HR'))) {
    return next();
  }

  return res.status(403).json({
    message: `Access denied. Only HR department members can perform this action. [TYPE: HR_ONLY]`
  });
};

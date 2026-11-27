// Auth (Module D). Tokens are signed JWTs; accounts live in the users collection (see userService.js).
// Contract other code relies on: requireAuth sets req.user = { id, name, email, role }.
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { HttpError } from '../errors.js';
import { normalise } from '../permissions.js';

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));

export function verifyAdminLogin(config, email, password) {
  const emailOk = safeEqual(String(email).toLowerCase(), config.adminEmail);
  const passOk = safeEqual(password, config.adminPassword);
  if (!(emailOk && passOk)) return null;
  return { id: 'u-admin', name: config.ownerName || 'Service provider', email: config.adminEmail, role: 'super_admin' };
}

export const signToken = (config, user) => jwt.sign(user, config.jwtSecret, { expiresIn: '8h', algorithm: 'HS256' });

export function requireAuth(config) {
  return (req, _res, next) => {
    const header = req.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    try {
      const claims = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
      if (config.isUserActive && !config.isUserActive(claims.id)) throw new Error('disabled');
      const { id, name, email, role, team } = normalise(claims);
      req.user = { id, name, email, role, ...(team ? { team } : {}) };
      next();
    } catch {
      next(new HttpError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'));
    }
  };
}

/** Use after requireAuth: only the listed roles may continue. The super admin always may. */
export const requireRole = (...roles) => (req, _res, next) =>
  req.user?.role === 'super_admin' || roles.includes(req.user?.role) ? next() : next(new HttpError(403, 'FORBIDDEN', 'Your role does not allow this action.'));

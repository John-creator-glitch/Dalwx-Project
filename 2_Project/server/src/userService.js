// Staff accounts (Module D). Roles: super_admin (the owner account), admin, manager and staff; staff belong to the sales or marketing team. See permissions.js for who may do what.
// Passwords are hashed with scrypt (salted). The ADMIN_EMAIL / ADMIN_PASSWORD from the environment stays as the permanent
// owner account: it cannot be disabled or edited here, so you can never lock yourself out.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { STAFF } from './constants.js';
import { HttpError } from './errors.js';
import { ROLES as ALL_ROLES, normalise } from './permissions.js';

const scrypt = promisify(crypto.scrypt);
// Roles accepted when creating or editing an account. "sales" and "marketing" are older names for staff in that team.
export const ROLES = ['admin', 'manager', 'staff', 'sales', 'marketing'];
export { ALL_ROLES };
export const MIN_PASSWORD = 10;
const OWNER_ID = 'u-admin';

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}
export async function verifyPassword(password, stored) {
  const [alg, saltHex, keyHex] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !saltHex || !keyHex) return false;
  const key = await scrypt(password, Buffer.from(saltHex, 'hex'), 64);
  const want = Buffer.from(keyHex, 'hex');
  return key.length === want.length && crypto.timingSafeEqual(key, want);
}

const pub = (raw) => { const u = normalise(raw); return { id: u.id, name: u.name, email: u.email, role: u.role, ...(u.team ? { team: u.team } : {}), active: u.active !== false, hasPassword: !!u.passwordHash, createdAt: u.createdAt }; };
// Sample sales staff already referenced by the demo leads. They can be assigned leads but cannot sign in until an admin sets a password.
const SEED = [{ id: 's-sana', name: 'Sana Malik', email: 'sana@dawlx.test' }, { id: 's-bilal', name: 'Bilal Ahmed', email: 'bilal@dawlx.test' }];

export function createUserService(collection, config) {
  let cache = [];
  const sync = () => {
    // keep the shared assignee list (constants.STAFF) equal to: owner + active users
    STAFF.splice(0, STAFF.length, { id: OWNER_ID, name: config.ownerName || 'Service provider', role: 'super_admin' }, ...cache.filter((u) => u.active !== false).map((u) => { const n = normalise(u); return { id: n.id, name: n.name, role: n.role, ...(n.team ? { team: n.team } : {}) }; }));
  };
  const reload = async () => { cache = await collection.all(); sync(); };
  config.isUserActive = (id) => id === OWNER_ID || cache.find((u) => u.id === id)?.active !== false; // lets requireAuth reject disabled accounts at once

  return {
    async init({ seedDemo }) {
      cache = await collection.all();
      if (cache.length === 0 && seedDemo) {
        for (const s of SEED) await collection.insert({ ...s, role: 'staff', team: 'sales', active: true, passwordHash: null, isDemo: true, createdAt: new Date().toISOString() });
      }
      // The shop owner is an ADMIN account created from settings (the super admin is the service provider, not the owner).
      const so = config.shopOwner;
      if (so && so.email !== config.adminEmail && !cache.some((u) => u.email === so.email)) {
        await collection.insert({ name: so.name, email: so.email, role: 'admin', active: true, passwordHash: await hashPassword(so.password), ...(so.isDemo ? { isDemo: true } : {}), createdAt: new Date().toISOString() });
      }
      await reload();
    },
    list: async () => { await reload(); return cache.map(pub); },
    async create({ name, email, password, role, team }) {
      email = email.toLowerCase();
      if (email === config.adminEmail || cache.some((u) => u.email === email)) throw new HttpError(409, 'EMAIL_TAKEN', 'A staff member with this email already exists.');
      const n = normalise({ role, team });
      const u = await collection.insert({ name, email, role: n.role, ...(n.team ? { team: n.team } : {}), active: true, passwordHash: await hashPassword(password), createdAt: new Date().toISOString() });
      await reload(); return pub(u);
    },
    async get(id) { const u = id === OWNER_ID ? { id, name: config.ownerName || 'Service provider', role: 'super_admin' } : cache.find((x) => x.id === id); return u ? pub(u) : null; },
    /** Who new leads can be handed to automatically: active sales-team staff who can actually sign in and see them. */
    assignPool(team = 'sales') { return cache.map(normalise).filter((u) => u.active !== false && u.role === 'staff' && u.team === team && u.passwordHash).map((u) => ({ id: u.id, name: u.name, email: u.email })); },
    async update(id, { name, role, team, active, password }) {
      if (id === OWNER_ID) throw new HttpError(400, 'OWNER_LOCKED', 'The owner account is set in the server environment and cannot be changed here.');
      const u = await collection.get(id);
      if (!u) throw new HttpError(404, 'NOT_FOUND', 'Staff member not found.');
      if (name !== undefined) u.name = name;
      if (role !== undefined) { const n = normalise({ role, team: team ?? u.team }); u.role = n.role; if (n.team) u.team = n.team; else delete u.team; }
      else if (team !== undefined && normalise(u).role === 'staff') u.team = team;
      if (active !== undefined) u.active = active;
      if (password !== undefined) u.passwordHash = await hashPassword(password);
      await collection.save(u); await reload(); return pub(u);
    },
    async authenticate(email, password) {
      const u = cache.find((x) => x.email === String(email).toLowerCase());
      // always do the hash work, so timing does not reveal whether the email exists
      const ok = await verifyPassword(password, u?.passwordHash ?? 'scrypt$00$00');
      if (!u || !ok || u.active === false) return null;
      const n = normalise(u); return { id: n.id, name: n.name, email: n.email, role: n.role, ...(n.team ? { team: n.team } : {}) };
    },
  };
}

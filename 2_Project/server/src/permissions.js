// Who may do what. One place, so the server routes, the tests and the written documents all say the same thing.
//
//  super_admin  the SERVICE PROVIDER's technical account (from the server environment), not the shop owner: everything,
//               and the only one who creates or edits admins.
//  admin        the SHOP OWNER: staff accounts (managers and staff), products, retention, audit log, everything managers can do.
//  manager      sees ALL leads, assigns and re-assigns them, exports, approves work. Cannot manage accounts or products.
//  staff        works only the leads assigned to them (sales team) or content/AI/dashboards (marketing team, leads read-only).
//               Staff can never assign leads.
export const ROLES = ['super_admin', 'admin', 'manager', 'staff'];
export const TEAMS = ['sales', 'marketing'];
export const CREATABLE_ROLES = ['admin', 'manager', 'staff'];
export const ROLE_LABEL = { super_admin: 'Super admin', admin: 'Admin (shop owner)', manager: 'Manager', staff: 'Staff' };

/** Older accounts and tokens used the roles "sales" and "marketing": they are now staff in that team. */
export function normalise(u = {}) {
  if (u.role === 'sales') return { ...u, role: 'staff', team: 'sales' };
  if (u.role === 'marketing') return { ...u, role: 'staff', team: 'marketing' };
  if (u.role === 'staff') return { ...u, team: TEAMS.includes(u.team) ? u.team : 'sales' };
  return u.role === 'manager' ? { ...u, team: TEAMS.includes(u.team) ? u.team : undefined } : u;
}

const is = (u, ...roles) => roles.includes(u?.role);
export const isManagerUp = (u) => is(u, 'super_admin', 'admin', 'manager');
/** Sales staff see only the leads assigned to them. */
export const seesOwnOnly = (u) => u?.role === 'staff' && u.team !== 'marketing';
/** Marketing staff read leads (no changes, no export). Everyone else with access can change leads they can see. */
export const canWriteLeads = (u) => isManagerUp(u) || seesOwnOnly(u);
export const canAssign = (u) => isManagerUp(u);
export const canManageUsers = (u) => is(u, 'super_admin', 'admin');
/** Admins manage managers and staff; only the super admin touches admins. Nobody edits the super admin here. */
export const canManageTarget = (actor, targetRole) => (actor?.role === 'super_admin' ? targetRole !== 'super_admin' : actor?.role === 'admin' && ['manager', 'staff'].includes(targetRole));
export const canGrantRole = (actor, role) => canManageTarget(actor, role) && CREATABLE_ROLES.includes(role);
/** Leads can be given to managers and staff, or taken by yourself. Never handed up to an admin by someone else. */
export const canReceiveLead = (actor, target) => target?.id === actor?.id || ['manager', 'staff'].includes(target?.role);

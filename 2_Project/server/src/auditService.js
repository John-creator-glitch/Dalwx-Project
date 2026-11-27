// Audit trail (who did what, when). Records staff actions only: never request bodies, passwords or lead contents.
const KEEP = 2000;

export function createAuditService(collection) {
  return {
    async record({ actor, role, action, target = '' }) {
      try {
        await collection.insert({ at: new Date().toISOString(), actor: actor || 'unknown', role: role || '', action, target });
        if ((await collection.count()) > KEEP + 200) {
          const old = (await collection.all()).sort((a, b) => a.at.localeCompare(b.at)).slice(0, 200);
          for (const o of old) await collection.remove(o.id);
        }
      } catch { /* an audit failure must never break the request */ }
    },
    async list(limit = 100) {
      return (await collection.all()).sort((a, b) => b.at.localeCompare(a.at)).slice(0, Math.min(Math.max(limit, 1), 500));
    },
  };
}

const PRIVATE_PREFIXES = ['/api/leads', '/api/staff', '/api/products', '/api/content'];

/** Express middleware: after a successful staff request that changes data (or exports leads), write one audit line. */
export function auditMiddleware(audit) {
  return (req, res, next) => {
    res.on('finish', () => {
      if (!req.user || res.statusCode >= 400) return;
      const path = (req.originalUrl || '').split('?')[0];
      if (!PRIVATE_PREFIXES.some((p) => path.startsWith(p))) return;
      const exportCsv = req.method === 'GET' && path.endsWith('/export.csv');
      if (req.method === 'GET' && !exportCsv) return;
      void audit.record({ actor: req.user.email, role: req.user.role, action: `${req.method} ${path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id')}`, target: path });
    });
    next();
  };
}

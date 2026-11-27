export function loadConfig(env = process.env) {
  const isProd = env.NODE_ENV === 'production';
  const jwtSecret = env.JWT_SECRET || (isProd ? '' : 'dev-only-secret-change-me');
  const adminPassword = env.ADMIN_PASSWORD || (isProd ? '' : 'ChangeMe123!');
  if (isProd && (!jwtSecret || !adminPassword)) {
    throw new Error('JWT_SECRET and ADMIN_PASSWORD are required when NODE_ENV=production');
  }
  if (isProd && jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters in production');
  if (isProd && env.SHOP_OWNER_PASSWORD && env.SHOP_OWNER_PASSWORD.length < 12) throw new Error('SHOP_OWNER_PASSWORD must be at least 12 characters in production');
  if (isProd && adminPassword.length < 12) throw new Error('ADMIN_PASSWORD must be at least 12 characters in production');
  return {
    isProd,
    trustProxy: env.TRUST_PROXY ? (Number(env.TRUST_PROXY) || env.TRUST_PROXY) : false, // set TRUST_PROXY=1 behind one reverse proxy so rate limits see real client IPs
    port: Number(env.PORT) || 4000,
    corsOrigin: env.CORS_ORIGIN || 'http://localhost:5173',
    publicUrl: env.PUBLIC_URL || env.CORS_ORIGIN || 'http://localhost:5173', // used to build unsubscribe links
    jwtSecret,
    // Super admin = the service provider's technical account (never the shop owner).
    ownerName: env.SUPER_ADMIN_NAME || 'Service provider',
    // Admin = the shop owner. Created at start-up from these settings; in development a labelled demo owner is created.
    shopOwner: env.SHOP_OWNER_EMAIL && env.SHOP_OWNER_PASSWORD
      ? { email: env.SHOP_OWNER_EMAIL.toLowerCase(), password: env.SHOP_OWNER_PASSWORD, name: env.SHOP_OWNER_NAME || 'Shop owner' }
      : !isProd && env.SEED_DEMO !== 'false' ? { email: 'owner@dawlx.test', password: 'ShopOwner123!', name: 'Shop owner', isDemo: true } : null,
    adminEmail: (env.ADMIN_EMAIL || 'admin@dawlx.test').toLowerCase(),
    adminPassword,
    databaseUrl: env.DATABASE_URL || env.POSTGRES_URL || env.SUPABASE_DB_URL || '',
    mongoUri: env.MONGODB_URI || '',
    dataFile: env.DATA_FILE || 'data/leads.json',
    seedDemo: env.SEED_DEMO !== 'false',
  };
}

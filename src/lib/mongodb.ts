import dns from 'dns';
import mongoose from 'mongoose';

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
  lastError: string | null;
  lastAttemptAt: number;
}

declare global {
  var __spendGuardMongoose: MongooseCache | undefined;
}

const cache: MongooseCache = global.__spendGuardMongoose ?? {
  conn: null,
  promise: null,
  lastError: null,
  lastAttemptAt: 0,
};
global.__spendGuardMongoose = cache;

let dnsConfigured = false;

function ensureReliableDnsForSrv() {
  if (dnsConfigured) return;
  dnsConfigured = true;
  try {
    // Fix Windows Node.js c-ares querySrv ECONNREFUSED on mongodb+srv:// URIs
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  } catch {
    // ignore if environment restricts dns.setServers
  }
}

export async function connectToMongoDB(): Promise<{
  connected: boolean;
  mongooseInstance: typeof mongoose | null;
  dbName: string | null;
  host: string | null;
  error: string | null;
}> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    const msg = 'MONGODB_URI is not set in environment.';
    cache.lastError = msg;
    console.info(`[SpendGuard] ${msg}`);
    return {
      connected: false,
      mongooseInstance: null,
      dbName: null,
      host: null,
      error: msg,
    };
  }

  if (cache.conn && mongoose.connection.readyState === 1) {
    return {
      connected: true,
      mongooseInstance: cache.conn,
      dbName: mongoose.connection.name || null,
      host: mongoose.connection.host || null,
      error: null,
    };
  }

  // Cooldown 10s between failed reconnect attempts so UI requests stay snappy
  const now = Date.now();
  if (!cache.promise && cache.lastError && now - cache.lastAttemptAt < 10_000) {
    return {
      connected: false,
      mongooseInstance: null,
      dbName: null,
      host: null,
      error: cache.lastError,
    };
  }

  ensureReliableDnsForSrv();

  try {
    if (!cache.promise) {
      cache.lastAttemptAt = now;
      cache.promise = mongoose.connect(uri, {
        serverSelectionTimeoutMS: 8000,
        connectTimeoutMS: 8000,
        family: 4,
      });
    }

    const conn = await cache.promise;
    cache.conn = conn;
    cache.lastError = null;
    console.info(
      `[SpendGuard] MongoDB Atlas connected (db: "${conn.connection.name}", host: "${conn.connection.host}")`,
    );
    return {
      connected: true,
      mongooseInstance: conn,
      dbName: conn.connection.name || null,
      host: conn.connection.host || null,
      error: null,
    };
  } catch (err: unknown) {
    cache.promise = null;
    cache.conn = null;
    const message =
      err instanceof Error ? err.message : 'Unknown MongoDB connection error';
    cache.lastError = message;
    console.error('[SpendGuard] MongoDB Atlas connection error:', message);
    return {
      connected: false,
      mongooseInstance: null,
      dbName: null,
      host: null,
      error: message,
    };
  }
}

export function getMongoLastError(): string | null {
  return cache.lastError;
}

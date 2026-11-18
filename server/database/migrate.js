/**
 * Runs schema.sql against DATABASE_URL.
 * Usage: npm run migrate
 */
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath)) {
  require('dotenv').config({ path: envPath });
} else {
  require('dotenv').config();
}

function getSsl(url) {
  if (!url) return false;
  if (url.includes('neon.tech') || url.includes('sslmode=require')) {
    return { rejectUnauthorized: false };
  }
  return process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false;
}

async function autoCreateDatabaseIfMissing(dbUrl) {
  try {
    const parsed = new URL(dbUrl);
    const targetDb = parsed.pathname.replace(/^\//, '');
    if (!targetDb || targetDb === 'postgres') return;

    // Connect to the default 'postgres' database on the same host
    const adminUrl = new URL(dbUrl);
    adminUrl.pathname = '/postgres';

    const adminPool = new Pool({
      connectionString: adminUrl.toString(),
      ssl: getSsl(adminUrl.toString()),
      connectionTimeoutMillis: 5000,
    });

    try {
      const checkRes = await adminPool.query(
        "SELECT 1 FROM pg_database WHERE datname = $1",
        [targetDb]
      );
      if (checkRes.rowCount === 0) {
        console.log(`ℹ️  Database "${targetDb}" does not exist. Creating it automatically...`);
        const safeName = targetDb.replace(/"/g, '""');
        await adminPool.query(`CREATE DATABASE "${safeName}"`);
        console.log(`✅ Database "${targetDb}" created successfully.`);
      }
    } finally {
      await adminPool.end();
    }
  } catch {
    // If admin database connection fails or user has no CREATE DB rights, continue to normal migration
  }
}

async function migrate() {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    console.error('\n❌ DATABASE_URL is not set in server/.env');
    console.error('👉 Example for local PostgreSQL:');
    console.error('   DATABASE_URL=postgresql://postgres:password@localhost:5432/mindvault\n');
    process.exit(1);
  }

  const dim = Number(process.env.EMBEDDING_DIMENSIONS) || 768;
  const sql = fs
    .readFileSync(path.join(__dirname, 'schema.sql'), 'utf8')
    .replace(/__EMBEDDING_DIM__/g, String(dim));

  try {
    await autoCreateDatabaseIfMissing(databaseUrl);
  } catch {}

  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: getSsl(databaseUrl),
  });

  try {
    console.log(`Running migrations (embedding dimension ${dim})...`);
    await pool.query(sql);
    console.log('✅ Database schema created/updated successfully.');
  } catch (err) {
    console.error('\n❌ Migration failed:', err.message);

    if (err.message && err.message.includes('extension "vector" is not available')) {
      console.error('\n⚠️  pgvector extension is required for MindVault AI.');
      console.error('👉 Quick Fix (Easiest with Docker):');
      console.error('   Run: docker compose up -d postgres');
      console.error('   This starts a ready-to-use PostgreSQL with pgvector on port 5432.\n');
    } else if (err.code === 'ECONNREFUSED') {
      console.error('\n⚠️  Could not connect to PostgreSQL. Is PostgreSQL running on the specified host/port?');
      console.error('👉 If using Docker, run: docker compose up -d postgres\n');
    } else if (err.code === '28P01') {
      console.error('\n⚠️  Password authentication failed. Please check the user and password in server/.env\n');
    }
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

migrate();

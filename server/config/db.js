const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
const { Pool } = require("pg");

const databaseUrl = process.env.DATABASE_URL;

console.log("=================================");
console.log("DATABASE CONFIG");
console.log("DATABASE_URL exists:", Boolean(databaseUrl));

if (databaseUrl) {
  try {
    const dbUrl = new URL(databaseUrl);

    console.log("DB host:", dbUrl.hostname);
    console.log("DB port:", dbUrl.port || "5432");
    console.log("DB name:", dbUrl.pathname.replace("/", ""));
    console.log("DB user:", dbUrl.username);
  } catch (error) {
    console.error("DATABASE_URL is invalid");
  }
} else {
  console.error("❌ DATABASE_URL is missing");
}

console.log("=================================");

const pool = new Pool({
  connectionString: databaseUrl,

  ssl:
    databaseUrl && (databaseUrl.includes("neon.tech") || databaseUrl.includes("sslmode=require"))
      ? { rejectUnauthorized: false }
      : process.env.NODE_ENV === "production"
      ? { rejectUnauthorized: false }
      : false,

  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 30000,
});

pool.on("connect", () => {
  console.log("✅ PostgreSQL connection established");
});

pool.on("error", (error) => {
  console.error("❌ PostgreSQL pool error");
  console.error("Code:", error.code);
  console.error("Message:", error.message);
});

async function query(text, params) {
  const start = Date.now();

  try {
    const result = await pool.query(text, params);

    const duration = Date.now() - start;

    if (process.env.NODE_ENV !== "production") {
      console.log("✅ SQL executed", {
        duration: `${duration}ms`,
        rows: result.rowCount,
      });
    }

    return result;
  } catch (error) {
    console.error("=================================");
    console.error("❌ DATABASE QUERY FAILED");
    console.error("Code:", error.code);
    console.error("Message:", error.message);
    console.error("=================================");

    throw error;
  }
}

async function testDatabaseConnection() {
  try {
    await pool.query("SELECT NOW()");
    console.log("✅ PostgreSQL database connection is working");
  } catch (error) {
    console.error("❌ PostgreSQL database connection failed");
    console.error("Code:", error.code);
    console.error("Message:", error.message);
  }
}

testDatabaseConnection();

module.exports = {
  pool,
  query,
};
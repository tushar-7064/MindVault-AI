
const admin = require("../config/firebase");
const { query } = require("../config/db");

// Emails listed in ADMIN_EMAILS (comma-separated) are promoted to admin.
function isBootstrapAdmin(email) {
  if (!email) return false;

  return (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());
}

async function verifyFirebaseToken(req, res, next) {
  try {
    // 1. Check Authorization header
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return res.status(401).json({
        success: false,
        message: "Missing Authorization header",
      });
    }

    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Invalid Authorization format",
      });
    }

    const token = authHeader.substring(7).trim();

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Missing authentication token",
      });
    }

    // 2. Verify Firebase ID token
    let decodedToken;

    try {
      // Safe diagnostics: never log the actual token.
      console.log("Firebase token diagnostics:", {
        headerExists: Boolean(authHeader),
        tokenExists: Boolean(token),
        tokenType: typeof token,
        tokenLength:
          typeof token === "string" ? token.length : 0,
        hasThreeParts:
          typeof token === "string" &&
          token.split(".").length === 3,
      });

      decodedToken = await admin.auth().verifyIdToken(token);
    } catch (firebaseError) {
      console.error("==========================================");
      console.error("FIREBASE TOKEN VERIFICATION FAILED");
      console.error("Code:", firebaseError.code);
      console.error("Message:", firebaseError.message);
      console.error("==========================================");

      return res.status(401).json({
        success: false,
        message: "Invalid Firebase authentication token",
      });
    }

    if (!decodedToken || !decodedToken.uid) {
      return res.status(401).json({
        success: false,
        message: "Firebase token does not contain a valid user ID",
      });
    }

    // 3. Get authenticated user information
    const firebaseUid = decodedToken.uid;
    const email = decodedToken.email || null;
    const name = decodedToken.name || null;

    // 4. Insert or update the user in PostgreSQL
    let result;

    try {
      result = await query(
        `
          INSERT INTO users (
            firebase_uid,
            email,
            name
          )
          VALUES ($1, $2, $3)
          ON CONFLICT (firebase_uid)
          DO UPDATE SET
            email = EXCLUDED.email,
            name = COALESCE(EXCLUDED.name, users.name),
            role = CASE
              WHEN $4 THEN 'admin'
              ELSE users.role
            END
          RETURNING
            id,
            firebase_uid,
            email,
            name,
            role
        `,
        [
          firebaseUid,
          email,
          name,
          isBootstrapAdmin(email),
        ]
      );
    } catch (databaseError) {
      console.error("==========================================");
      console.error("USER DATABASE ERROR");
      console.error("Code:", databaseError.code);
      console.error("Message:", databaseError.message);
      console.error("Detail:", databaseError.detail);
      console.error("Hint:", databaseError.hint);
      console.error("Constraint:", databaseError.constraint);
      console.error("Table:", databaseError.table);
      console.error("Column:", databaseError.column);
      console.error("==========================================");

      return res.status(500).json({
        success: false,
        message: "User database operation failed",
        ...(process.env.NODE_ENV !== "production" && {
          databaseError: databaseError.message,
          code: databaseError.code,
          detail: databaseError.detail,
        }),
      });
    }

    // 5. Ensure the user exists
    if (!result.rows || result.rows.length === 0) {
      return res.status(500).json({
        success: false,
        message: "Unable to create or find authenticated user",
      });
    }

    const user = result.rows[0];

    // 6. Attach authenticated user to the request
    req.user = {
      id: user.id,
      firebaseUid: user.firebase_uid,
      email: user.email,
      name: user.name,
      role: user.role,
    };

    return next();
  } catch (error) {
    console.error("==========================================");
    console.error("AUTH MIDDLEWARE ERROR");
    console.error("Code:", error.code);
    console.error("Message:", error.message);
    console.error("==========================================");

    return res.status(500).json({
      success: false,
      message: "Authentication service error",
    });
  }
}

module.exports = verifyFirebaseToken;
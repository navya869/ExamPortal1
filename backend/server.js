const express = require("express");
const cors = require("cors");
const path = require("path");
const mongoose = require("mongoose");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const studentRoutes = require("./routes/studentRoutes");
const adminRoutes = require("./routes/adminRoutes");

const app = express();
const isProduction = process.env.NODE_ENV === "production";
const allowedOrigins = new Set(
  [
    ...(process.env.CORS_ORIGINS || "").split(",").map((origin) => origin.trim()).filter(Boolean),
    ...(!isProduction
      ? ["http://localhost:5173", "http://127.0.0.1:5173"]
      : []),
  ].map((origin) => {
    const parsedOrigin = new URL(origin);
    if (
      !["http:", "https:"].includes(parsedOrigin.protocol) ||
      parsedOrigin.username ||
      parsedOrigin.password ||
      parsedOrigin.pathname !== "/" ||
      parsedOrigin.search ||
      parsedOrigin.hash
    ) {
      throw new Error("CORS_ORIGINS entries must be HTTP(S) origins without paths or credentials");
    }
    return parsedOrigin.origin;
  }),
);
let databaseConnectionPromise = null;
mongoose.connection.on("disconnected", () => {
  databaseConnectionPromise = null;
});

app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.has(origin));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type"],
}));
app.use(express.json({ limit: "1mb" }));

app.use("/api", (req, res, next) => {
  const origin = req.get("origin");
  if (!origin || ["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();

  let originUrl;
  try {
    originUrl = new URL(origin);
  } catch {
    return res.status(403).json({ success: false, message: "Request origin is not allowed" });
  }

  const requestHost = req.get("host");
  const requestProtocol = req.get("x-forwarded-proto")?.split(",")[0].trim() || req.protocol;
  if (
    !allowedOrigins.has(originUrl.origin) &&
    originUrl.origin !== `${requestProtocol}://${requestHost}`
  ) {
    return res.status(403).json({ success: false, message: "Request origin is not allowed" });
  }
  return next();
});

async function ensureDatabaseConnection() {
  if (mongoose.connection.readyState === 1) return;
  if (!databaseConnectionPromise) {
    databaseConnectionPromise = connectDB();
  }
  try {
    await databaseConnectionPromise;
  } catch (error) {
    databaseConnectionPromise = null;
    throw error;
  }
}

if (process.env.VERCEL || process.env.NETLIFY) {
  app.use("/api", async (req, res, next) => {
    if (!process.env.JWT_SECRET || Buffer.byteLength(process.env.JWT_SECRET, "utf8") < 32) {
      return res.status(503).json({
        success: false,
        message: "Authentication is not configured on this server",
      });
    }
    try {
      await ensureDatabaseConnection();
      next();
    } catch (error) {
      next(error);
    }
  });
}

app.get("/", (req, res) => {
  res.json({ success: true, message: "Exam Portal Backend is running" });
});

app.get("/api/health", (req, res) => {
  const database = mongoose.connection.readyState === 1
    ? "connected"
    : "disconnected";

  res.status(database === "connected" ? 200 : 503).json({
    success: database === "connected",
    message: database === "connected"
      ? "Backend and database are ready"
      : "Database is unavailable",
    database,
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api", studentRoutes);

app.use("/api", (req, res) => {
  res.status(404).json({
    success: false,
    message: "API endpoint not found",
  });
});

app.use("/api", (error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  const status = Number.isInteger(error.status) ? error.status : 500;
  const databaseUnavailable = status >= 500 && mongoose.connection.readyState !== 1;
  res.status(databaseUnavailable ? 503 : status).json({
    success: false,
    message: status === 400
      ? "Invalid JSON request body"
      : databaseUnavailable
        ? "Database is unavailable. Check the backend database connection and try again."
        : "Unable to complete your request",
  });
});

async function connectWithRetry() {
  try {
    await connectDB();
  } catch (error) {
    console.error(
      `Database connection failed (${error.name || "UnknownError"}); retrying in 10 seconds.`,
    );
    const retryTimer = setTimeout(connectWithRetry, 10000);
    retryTimer.unref();
  }
}

const startServer = async () => {
  try {
    if (!process.env.JWT_SECRET || Buffer.byteLength(process.env.JWT_SECRET, "utf8") < 32) {
      throw new Error("JWT_SECRET must be configured with at least 32 bytes");
    }

    const port = Number(process.env.PORT || 5000);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("PORT must be a valid TCP port");
    }

    const server = app.listen(port);
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    console.log(`Server running on port ${port}`);
    void connectWithRetry();
    return server;
  } catch (error) {
    console.error(
      "Server startup failed:",
      error.code || error.message || error.name || "UnknownError",
    );
    throw error;
  }
};

if (require.main === module) {
  startServer().catch(() => {
    process.exitCode = 1;
  });
}

module.exports = app;
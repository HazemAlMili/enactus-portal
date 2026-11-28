// server/src/index.ts
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import helmet from "helmet";
import { coarseRequestLimiter } from "./lib/requestLimits";
import { reportError } from "./lib/errorDiagnostics";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Trust the single Vercel/production reverse-proxy hop so express-rate-limit
// resolves the real client IP from X-Forwarded-For without ERR_ERL_UNEXPECTED_X_FORWARDED_FOR
// and prevents distinct clients behind the proxy from sharing one anonymous rate-limit bucket.
if (process.env.VERCEL || process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.use(helmet());

const allowedOrigins = [
  "http://localhost:3000",
  "http://localhost:3001",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:3001",
  "https://enactus-portal.vercel.app",
  "https://enactus-portal-server.vercel.app",
  process.env.FRONTEND_URL,
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow server-to-server or tools with no origin
      if (!origin) return callback(null, true);
      if (allowedOrigins.indexOf(origin) !== -1) {
        callback(null, true);
      } else {
        console.warn(`⚠️ CORS blocked origin: ${origin}`);
        // Deny unknown origins
        return callback(new Error("Not allowed by CORS"));
      }
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
    allowedHeaders: [
      "Content-Type",
      "X-Recruitment-Operation",
      "Authorization",
      "Cache-Control",
      "Pragma",
      "Expires",
      "X-Requested-With",
      "Accept",
      "Accept-Version",
      "Content-Length",
      "Content-MD5",
      "Date",
      "X-Api-Version",
      "X-CSRF-Token",
    ],
    exposedHeaders: ["Cache-Control", "Pragma", "Expires", "X-Cache"],
    credentials: true,
    preflightContinue: false,
    optionsSuccessStatus: 204,
  }),
);

// Handle preflight requests for all routes
app.use((req, res, next) => {
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  next();
});

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET, POST, PUT, DELETE, OPTIONS, PATCH",
    );
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, Cache-Control, Pragma, Expires, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Date, X-Api-Version, X-CSRF-Token, X-Recruitment-Operation",
    );
  }
  next();
});

// Cache Busting
app.use((_req, res, next) => {
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, proxy-revalidate",
  );
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Surrogate-Control", "no-store");
  next();
});

// Rate Limiting
app.use("/api", coarseRequestLimiter);

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Simple sanitization (NoSQL injection no longer relevant, keeping XSS guard)
app.use((req, _res, next) => {
  try {
    const sanitize = (obj: any): any => {
      if (!obj || typeof obj !== "object") return obj;
      if (Array.isArray(obj)) {
        obj.forEach((item: any) => sanitize(item));
        return obj;
      }
      for (const key in obj) {
        if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
        if (typeof obj[key] === "string") {
          obj[key] = obj[key].replace(
            /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
            "",
          );
        } else if (typeof obj[key] === "object" && obj[key] !== null) {
          sanitize(obj[key]);
        }
      }
      return obj;
    };
    if (req.body) sanitize(req.body);
  } catch (error) {
    // Vercel lazily parses req.body and can throw here. Do not swallow parser
    // failures or log the submitted body; let the normal error response handle it.
    return next(error);
  }
  next();
});

// Route Handlers
import authRoutes from "./routes/authRoutes";
import taskRoutes from "./routes/taskRoutes";
import hourRoutes from "./routes/hourRoutes";
import userRoutes from "./routes/userRoutes";
import healthRoutes from "./routes/health";
import adminRoutes from "./routes/adminRoutes";

app.use("/api/auth", authRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/hours", hourRoutes);
app.use("/api/users", userRoutes);
app.use("/api/health", healthRoutes);
app.use("/api/admin", adminRoutes);

app.get("/", (_req, res) => {
  res.send("Enactus Portal API Running (Supabase)");
});

// Global Error Handler - CRITICAL: Preserve CORS headers on errors
app.use(
  (
    err: any,
    req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    const invalidJson = err?.type === 'entity.parse.failed' ||
      (err?.statusCode === 400 && err?.message === 'Invalid JSON');
    if (invalidJson) console.error('Invalid JSON request body');
    const traceId = invalidJson ? undefined : reportError('http.unhandled', err);

    // Re-apply CORS headers to error responses
    // This prevents 500 errors from being masked as CORS errors
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, DELETE, PATCH, OPTIONS",
      );
      res.setHeader(
        "Access-Control-Allow-Headers",
        "X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization, Cache-Control, Pragma, Expires, X-Recruitment-Operation",
      );
    }

    res.status(invalidJson ? 400 : 500).json({
      message: invalidJson ? 'Invalid JSON request body' : "Internal server error",
      ...(!invalidJson ? { error: 'The request could not be completed. Please retry.', code: 'INTERNAL_ERROR', traceId } : {}),
    });
  },
);

export default app;

// Server Startup
if (!process.env.VERCEL && process.env.NODE_ENV !== "test") {
  console.log("🚀 Starting Enactus Portal Server (Supabase)...");
  app.listen(PORT, () => {
    console.log(`✅ Server running on port ${PORT}`);
    console.log(`🌐 API available at http://localhost:${PORT}`);
    console.log(`❤️ Health check: http://localhost:${PORT}/api/health`);
  });
}

import type { VercelRequest, VercelResponse } from "@vercel/node";
import app from "../src/index";

// Vercel serverless handler
export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Set CORS headers BEFORE any processing
  const origin = req.headers.origin;
  const allowedOrigins = [
    "http://localhost:3000",
    "http://localhost:3001",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:3001",
    "https://enactus-portal.vercel.app",
    "https://enactus-portal-server.vercel.app",
    process.env.FRONTEND_URL,
  ].filter(Boolean) as string[];

  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET, POST, PUT, DELETE, OPTIONS, PATCH",
    );
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, Cache-Control, Pragma, Expires, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Date, X-Api-Version, X-CSRF-Token",
    );
  }

  // Handle OPTIONS preflight immediately
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  try {
    // Pass to Express app
    return app(req, res);
  } catch (error) {
    console.error("Serverless function error:", error);
    return res.status(500).json({
      error: "Internal server error",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
}

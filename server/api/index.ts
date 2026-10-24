import type { VercelRequest, VercelResponse } from "@vercel/node";
import app from "../src/index";

// Helper function to set CORS headers
function setCorsHeaders(res: VercelResponse, origin: string | undefined) {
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
      "GET, POST, PUT, DELETE, PATCH, OPTIONS",
    );
    res.setHeader(
      "Access-Control-Allow-Headers",
      "X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization, Cache-Control, Pragma, Expires, X-Recruitment-Operation",
    );
  }
}

// Vercel serverless handler
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const origin = req.headers.origin;

  // Set CORS headers BEFORE any processing
  setCorsHeaders(res, origin);

  // Handle OPTIONS preflight immediately - CRITICAL for CORS
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  try {
    // Pass to Express app
    return app(req, res);
  } catch (error) {
    console.error("Serverless function error:", error);

    // CRITICAL: Re-apply CORS headers on error responses
    // This prevents 500 errors from being masked as CORS errors
    setCorsHeaders(res, origin);

    return res.status(500).json({
      error: "Internal server error",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
}

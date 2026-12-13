import { adminRequired } from "@/lib/http";

export const runtime = "nodejs";

export function GET(request: Request) {
  const denied = adminRequired(request);
  return denied ?? Response.json({ email: process.env.ADMIN_EMAIL || "admin" }, { headers: { "Cache-Control": "no-store" } });
}

import { schedulesCollection } from "@/lib/database";

export const runtime = "nodejs";

export async function GET() {
  try {
    const collection = await schedulesCollection();
    await collection.estimatedDocumentCount();
    return Response.json({ status: "ok", storage: "mongodb" });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}

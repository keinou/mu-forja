import { promises as fs } from "fs";
import path from "path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MANIFEST = path.join("D:\\dev\\MuPatchFiles", "manifest.json");

export async function GET() {
  try {
    const text = await fs.readFile(MANIFEST, "utf8");
    JSON.parse(text);
    return new Response(text, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return Response.json(
      { error: "manifest_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

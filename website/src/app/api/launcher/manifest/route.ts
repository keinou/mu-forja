import { promises as fs } from "fs";
import path from "path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MANIFEST = path.join("D:\dev\MuPatchFiles", "manifest.json");
const SIG_FILE = path.join("D:\dev\MuPatchFiles", "manifest.json.sig");

export async function GET() {
  try {
    const text = await fs.readFile(MANIFEST, "utf8");
    JSON.parse(text);
    const headers: Record<string, string> = {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    };
    try {
      const sig = (await fs.readFile(SIG_FILE, "utf8")).trim();
      if (sig) headers["X-Manifest-Signature"] = sig;
    } catch {
      // signature file optional for legacy callers
    }
    return new Response(text, { status: 200, headers });
  } catch {
    return Response.json(
      { error: "manifest_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

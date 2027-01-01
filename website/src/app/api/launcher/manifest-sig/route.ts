import { promises as fs } from "fs";
import path from "path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const SIG_FILE = path.join("D:/dev/MuPatchFiles", "manifest.json.sig");

export async function GET() {
  try {
    const sig = (await fs.readFile(SIG_FILE, "utf8")).trim();
    if (!sig) throw new Error("empty");
    return new Response(sig, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return Response.json(
      { error: "signature_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

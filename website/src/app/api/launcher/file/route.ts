import { createReadStream, promises as fs } from "fs";
import path from "path";
import { Readable } from "stream";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ROOT = path.resolve("D:\\dev\\MuPatchFiles");

function fullyDecode(input: string): string | null {
  let current = input;
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(current);
      if (next === current) return current;
      current = next;
    } catch {
      return null;
    }
  }
  return current;
}

function isUnsafe(rel: string): boolean {
  if (!rel || rel.length > 240) return true;
  if (rel.includes("\0")) return true;
  const decoded = fullyDecode(rel);
  if (decoded === null) return true;
  for (const value of [rel, decoded]) {
    if (!value || value.includes("\0")) return true;
    if (value.includes("..")) return true;
    if (value.includes(":")) return true;
    if (path.isAbsolute(value)) return true;
    if (value.startsWith("/") || value.startsWith("\\")) return true;
    if (/^[a-zA-Z]:/.test(value)) return true;
  }
  return false;
}

function resolveInside(rel: string): string | null {
  const decoded = fullyDecode(rel);
  if (decoded === null || isUnsafe(rel)) return null;
  const normalized = decoded.replace(/\\/g, "/");
  if (normalized.split("/").some((part) => part === ".." || part === "")) return null;
  const resolved = path.resolve(ROOT, normalized);
  const rootWithSep = ROOT.endsWith(path.sep) ? ROOT : ROOT + path.sep;
  if (resolved !== ROOT && !resolved.startsWith(rootWithSep)) return null;
  return resolved;
}

export async function GET(req: Request) {
  const rel = new URL(req.url).searchParams.get("path") ?? "";
  const resolved = resolveInside(rel);
  if (!resolved) {
    return Response.json({ error: "invalid_path" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  let stat;
  try {
    stat = await fs.stat(resolved);
  } catch {
    return Response.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  if (!stat.isFile()) {
    return Response.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  const real = await fs.realpath(resolved);
  const rootReal = await fs.realpath(ROOT);
  const rootWithSep = rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep;
  if (real !== rootReal && !real.startsWith(rootWithSep)) {
    return Response.json({ error: "invalid_path" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  const stream = createReadStream(real);
  const body = Readable.toWeb(stream) as ReadableStream;
  const filename = path.basename(real).replace(/"/g, "");
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(stat.size),
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

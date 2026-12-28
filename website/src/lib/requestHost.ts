import { headers } from "next/headers";
import { site } from "@/config/site";

/** URL do client web baseada no host pelo qual o visitante abriu o site. */
export async function webClientUrlForRequest(): Promise<string> {
  if (site.links.webClientHost) {
    return `${site.links.webClientHost}:${site.links.webClientPort}${site.links.webClientPath}`;
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const hostname = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0];
  return `http://${hostname}:${site.links.webClientPort}${site.links.webClientPath}`;
}

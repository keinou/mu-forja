export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export function corsJson(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: corsHeaders });
}

export function corsOptions(): Response {
  return new Response(null, { status: 204, headers: corsHeaders });
}

const base = (process.env.API_URL ?? "http://127.0.0.1:8000") + "/v1/routes";

async function proxy(request: Request) {
  try {
    const post = request.method === "POST";
    const body = post ? await request.text() : undefined;
    if (body && body.length > 4096) return new Response(null, { status: 413 });
    if (process.env.VERCEL || process.env.BUNDLED_ROUTES === "1") {
      const { localRoute } = await import("./local");
      return localRoute(body);
    }
    const res = await fetch(base + (post ? "" : "/graph"), {
      method: request.method,
      body,
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    return Response.json(await res.json(), { status: res.status });
  } catch {
    return Response.json(
      { detail: "Routing service unavailable." },
      { status: 503 },
    );
  }
}
export { proxy as GET, proxy as POST };

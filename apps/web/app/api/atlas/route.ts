import { NextRequest } from "next/server";
export async function GET(req: NextRequest) {
  const params = new URLSearchParams(req.nextUrl.searchParams);
  const action = params.get("action");
  const path =
    action === "terrain"
      ? "/terrain"
      : action === "file"
        ? "/file"
        : action === "point"
          ? "/point"
          : "";
  params.delete("action");
  try {
    const r = await fetch(
      (process.env.API_URL ??
        (process.env.VERCEL
          ? "https://terramind-pune-api.vercel.app"
          : "http://127.0.0.1:8000")) +
        "/v1/atlas" +
        path +
        "?" +
        params,
      { cache: "no-store", signal: AbortSignal.timeout(30000) },
    );
    return new Response(r.body, {
      status: r.status,
      headers: {
        "content-type":
          r.headers.get("content-type") ?? "application/octet-stream",
        "cache-control": r.headers.get("cache-control") ?? "no-store",
      },
    });
  } catch {
    return Response.json({ detail: "Atlas service offline" }, { status: 503 });
  }
}

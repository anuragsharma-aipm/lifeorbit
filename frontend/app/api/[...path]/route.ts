import type { NextRequest } from "next/server";

// The browser only ever talks to this origin. The API stays on the private container network.
const API = process.env.API_URL ?? "http://localhost:8000";
const PASS = ["accept", "content-type", "cookie", "user-agent", "x-lifeorbit"];

async function proxy(req: NextRequest) {
  const headers = new Headers();
  for (const name of PASS) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }
  // The last entry was added by the nearest proxy, so it is the hardest one to fake.
  headers.set("x-lifeorbit-client", req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ?? "");
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer();
  try {
    const res = await fetch(`${API}${req.nextUrl.pathname}${req.nextUrl.search}`, {
      method: req.method, headers, body, redirect: "manual", cache: "no-store",
    });
    const out = new Headers();
    for (const name of ["content-type", "content-disposition", "cache-control"]) {
      const value = res.headers.get(name);
      if (value) out.set(name, value);
    }
    for (const cookie of res.headers.getSetCookie()) out.append("set-cookie", cookie);
    return new Response(res.status === 204 ? null : res.body, { status: res.status, headers: out });
  } catch {
    return Response.json({ error: { code: "api_unreachable", params: {} } }, { status: 503 });
  }
}

export { proxy as DELETE, proxy as GET, proxy as PATCH, proxy as POST, proxy as PUT };

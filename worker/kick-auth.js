/**
 * SMK Companion — Kick OAuth relay (Cloudflare Worker)
 * Secrets required: KICK_CLIENT_ID, KICK_CLIENT_SECRET
 * Configure ALLOWED_ORIGIN to the exact GitHub Pages origin.
 * Never log request bodies or OAuth tokens.
 */
const cors = origin => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
});
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = env.ALLOWED_ORIGIN || "https://ashta66.github.io";
    const url = new URL(request.url);
    // The health endpoint is safe to open directly in a browser (GET has no Origin header).
    if (request.method === "GET" && url.pathname === "/health" && (!origin || origin === allowed)) {
      return Response.json({
        ok: true,
        worker: "smk-kick-auth",
        configured: {
          clientId: Boolean(env.KICK_CLIENT_ID),
          clientSecret: Boolean(env.KICK_CLIENT_SECRET),
          redirectUri: Boolean(env.KICK_REDIRECT_URI),
          allowedOrigin: Boolean(env.ALLOWED_ORIGIN)
        },
        // Names only: never expose binding values or secrets.
        bindingNames: Object.keys(env).sort()
      }, { headers: { ...cors(allowed), "Cache-Control": "no-store" } });
    }
    if (origin !== allowed) return new Response("Origin not allowed", { status: 403 });
    if (request.method === "OPTIONS") return new Response(null, { headers: cors(allowed) });
    if (request.method !== "POST" || !["/kick/token", "/kick/refresh"].includes(url.pathname)) {
      return Response.json({ error: "Not found" }, { status: 404, headers: cors(allowed) });
    }
    let input;
    try { input = await request.json(); } catch {
      return Response.json({ error: "Invalid JSON" }, { status: 400, headers: cors(allowed) });
    }
    if (!env.KICK_CLIENT_ID || !env.KICK_CLIENT_SECRET || !env.KICK_REDIRECT_URI) {
      return Response.json({ error: "Worker secrets or redirect URI are not configured." }, { status: 503, headers: cors(allowed) });
    }
    const form = new URLSearchParams({
      client_id: env.KICK_CLIENT_ID,
      client_secret: env.KICK_CLIENT_SECRET
    });
    if (url.pathname === "/kick/token") {
      for (const key of ["code", "redirect_uri", "code_verifier"]) {
        if (typeof input[key] !== "string" || !input[key]) {
          return Response.json({ error: "Missing " + key }, { status: 400, headers: cors(allowed) });
        }
        form.set(key, input[key]);
      }
      if (input.client_id !== env.KICK_CLIENT_ID || input.redirect_uri !== env.KICK_REDIRECT_URI) {
        return Response.json({ error: "Client ID or redirect URI mismatch" }, { status: 400, headers: cors(allowed) });
      }
      form.set("grant_type", "authorization_code");
    } else {
      if (typeof input.refresh_token !== "string" || !input.refresh_token) {
        return Response.json({ error: "Missing refresh_token" }, { status: 400, headers: cors(allowed) });
      }
      form.set("refresh_token", input.refresh_token);
      form.set("grant_type", "refresh_token");
    }
    try {
      const upstream = await fetch("https://id.kick.com/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json" },
        body: form
      });
      const payload = await upstream.json().catch(() => ({}));
      return Response.json(upstream.ok ? payload : { error: payload.error_description || payload.error || "Kick token exchange failed", status: upstream.status }, {
        status: upstream.ok ? 200 : upstream.status,
        headers: { ...cors(allowed), "Cache-Control": "no-store" }
      });
    } catch {
      return Response.json({ error: "Could not reach Kick OAuth." }, { status: 502, headers: cors(allowed) });
    }
  }
};

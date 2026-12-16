/**
 * SMK Companion — Kick OAuth relay + signed webhook receiver.
 * Secrets: KICK_CLIENT_ID, KICK_CLIENT_SECRET
 * KV binding: KICK_CHAT_KV
 */
const cors = origin => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
});
let cachedKickKey;
let cachedKickKeyAt = 0;
const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
function b64bytes(value) {
  const raw = atob(value);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
async function kickPublicKey() {
  if (cachedKickKey && Date.now() - cachedKickKeyAt < 3600000) return cachedKickKey;
  const response = await fetch("https://api.kick.com/public/v1/public-key");
  if (!response.ok) throw new Error("Kick public key unavailable");
  const result = await response.json();
  const pem = result?.data?.public_key || result?.public_key;
  if (typeof pem !== "string") throw new Error("Kick public key response invalid");
  const der = b64bytes(pem.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s/g, ""));
  cachedKickKey = await crypto.subtle.importKey("spki", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  cachedKickKeyAt = Date.now();
  return cachedKickKey;
}
async function verifyKick(request, rawBody) {
  const id = request.headers.get("Kick-Event-Message-Id");
  const timestamp = request.headers.get("Kick-Event-Message-Timestamp");
  const signature = request.headers.get("Kick-Event-Signature");
  if (!id || !timestamp || !signature) return false;
  const sentAt = Date.parse(timestamp);
  if (!Number.isFinite(sentAt) || Math.abs(Date.now() - sentAt) > 5 * 60 * 1000) return false;
  const signed = new TextEncoder().encode(id + "." + timestamp + "." + rawBody);
  return crypto.subtle.verify("RSASSA-PKCS1-v1_5", await kickPublicKey(), b64bytes(signature), signed);
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = env.ALLOWED_ORIGIN || "https://ashta66.github.io";
    const url = new URL(request.url);
    const headers = cors(allowed);

    if (request.method === "GET" && url.pathname === "/health" && (!origin || origin === allowed)) {
      return json({
        ok: true, worker: "smk-kick-auth",
        configured: {
          clientId: Boolean(env.KICK_CLIENT_ID),
          clientSecret: Boolean(env.KICK_CLIENT_SECRET),
          redirectUri: Boolean(env.KICK_REDIRECT_URI),
          allowedOrigin: Boolean(env.ALLOWED_ORIGIN),
          chatStorage: Boolean(env.KICK_CHAT_KV)
        },
        bindingNames: Object.keys(env).sort()
      }, 200, headers);
    }

    // Kick server-to-server webhook: no browser Origin header is expected.
    if (request.method === "POST" && url.pathname === "/kick/webhook") {
      if (!env.KICK_CHAT_KV) return json({ error: "Chat storage is not configured" }, 503);
      const rawBody = await request.text();
      if (rawBody.length > 256000) return json({ error: "Payload too large" }, 413);
      let valid = false;
      try { valid = await verifyKick(request, rawBody); } catch { valid = false; }
      if (!valid) return json({ error: "Invalid webhook signature or timestamp" }, 401);
      const id = request.headers.get("Kick-Event-Message-Id");
      const type = request.headers.get("Kick-Event-Type") || "";
      if (type !== "chat.message.sent") return json({ ok: true, ignored: true });
      const duplicate = await env.KICK_CHAT_KV.get("seen:" + id);
      if (duplicate) return json({ ok: true, duplicate: true });
      let payload;
      try { payload = JSON.parse(rawBody); } catch { return json({ error: "Invalid JSON" }, 400); }
      if (!payload || typeof payload !== "object" || !payload.message_id || !payload.sender || typeof payload.sender.username !== "string" || typeof payload.content !== "string") return json({ error: "Unexpected chat payload" }, 400);
      const item = {
        id,
        receivedAt: Date.now(),
        platform: "Kick",
        eventType: type,
        payload
      };
      const key = "msg:" + String(item.receivedAt).padStart(13, "0") + ":" + id;
      await env.KICK_CHAT_KV.put("seen:" + id, "1", { expirationTtl: 600 });
      await env.KICK_CHAT_KV.put(key, JSON.stringify(item), { expirationTtl: 3600 });
      return json({ ok: true });
    }

    if (origin !== allowed) return new Response("Origin not allowed", { status: 403 });
    if (request.method === "OPTIONS") return new Response(null, { headers });
    if (request.method === "GET" && url.pathname === "/kick/messages") {
      if (!env.KICK_CHAT_KV) return json({ error: "Chat storage is not configured" }, 503, headers);
      const after = Number(url.searchParams.get("after") || 0);
      const listed = await env.KICK_CHAT_KV.list({ prefix: "msg:", limit: 1000 });
      const items = await Promise.all(listed.keys.map(async entry => {
        const value = await env.KICK_CHAT_KV.get(entry.name);
        return value ? JSON.parse(value) : null;
      }));
      return json({ messages: items.filter(x => x && x.receivedAt > after).sort((a,b) => a.receivedAt-b.receivedAt) }, 200, headers);
    }

    if (request.method === "POST" && url.pathname === "/kick/subscribe") {
      let input;
      try { input = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400, headers); }
      if (typeof input.access_token !== "string" || !input.access_token) return json({ error: "Missing access_token" }, 400, headers);
      try {
        const profileResponse = await fetch("https://api.kick.com/public/v1/users", {
          headers: { "Authorization": "Bearer " + input.access_token, "Accept": "application/json" }
        });
        const profilePayload = await profileResponse.json().catch(() => ({}));
        if (!profileResponse.ok) {
          return json({ error: "Could not read the authenticated Kick account.", details: profilePayload }, profileResponse.status, headers);
        }
        const profile = Array.isArray(profilePayload.data) ? profilePayload.data[0] : profilePayload.data;
        const broadcasterId = profile?.user_id ?? profile?.id;
        if (!broadcasterId) {
          return json({ error: "Kick did not return a broadcaster user ID for this account.", details: profilePayload }, 502, headers);
        }
        const upstream = await fetch("https://api.kick.com/public/v1/events/subscriptions", {
          method: "POST",
          headers: { "Authorization": "Bearer " + input.access_token, "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({
            broadcaster_user_id: Number(broadcasterId),
            events: [{ name: "chat.message.sent", version: 1 }],
            method: "webhook"
          })
        });
        const payload = await upstream.json().catch(() => ({}));
        if (!upstream.ok) {
          return json({ error: payload.message || "Kick subscription failed", details: payload, broadcaster: { user_id: broadcasterId, name: profile?.name || null } }, upstream.status, headers);
        }

        // A 200 from POST is not proof that Kick persisted the subscription.
        // Verify it through the official listing endpoint before reporting success.
        let verification = { checked: false, registered: false, count: null, subscriptionIds: [], error: null };
        try {
          const checkUrl = new URL("https://api.kick.com/public/v1/events/subscriptions");
          checkUrl.searchParams.set("broadcaster_user_id", String(broadcasterId));
          const checkResponse = await fetch(checkUrl, {
            headers: { "Authorization": "Bearer " + input.access_token, "Accept": "application/json" }
          });
          const checkPayload = await checkResponse.json().catch(() => ({}));
          if (!checkResponse.ok) {
            verification.error = "Kick accepted the request but its subscription list could not be checked (HTTP " + checkResponse.status + ").";
          } else {
            const rows = Array.isArray(checkPayload.data) ? checkPayload.data : [];
            const matches = rows.filter(item =>
              Number(item.broadcaster_user_id) === Number(broadcasterId) &&
              (item.event === "chat.message.sent" || item.name === "chat.message.sent") &&
              Number(item.version) === 1 &&
              (!item.method || item.method === "webhook")
            );
            verification = {
              checked: true,
              registered: matches.length > 0,
              count: rows.length,
              subscriptionIds: matches.map(item => item.id || item.subscription_id).filter(Boolean),
              error: null
            };
          }
        } catch {
          verification.error = "Kick accepted the request but the subscription list could not be reached.";
        }

        return json({
          ...payload,
          broadcaster: { user_id: broadcasterId, name: profile?.name || null },
          verification
        }, 200, headers);
      } catch (error) {
        return json({ error: "Could not reach Kick Events API.", details: String(error?.message || error) }, 502, headers);
      }
    }

    if (request.method !== "POST" || !["/kick/token", "/kick/refresh"].includes(url.pathname)) {
      return json({ error: "Not found" }, 404, headers);
    }
    let input;
    try { input = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400, headers); }
    if (!env.KICK_CLIENT_ID || !env.KICK_CLIENT_SECRET || !env.KICK_REDIRECT_URI) {
      return json({ error: "Worker secrets or redirect URI are not configured." }, 503, headers);
    }
    const form = new URLSearchParams({ client_id: env.KICK_CLIENT_ID, client_secret: env.KICK_CLIENT_SECRET });
    if (url.pathname === "/kick/token") {
      for (const key of ["code", "redirect_uri", "code_verifier"]) {
        if (typeof input[key] !== "string" || !input[key]) return json({ error: "Missing " + key }, 400, headers);
        form.set(key, input[key]);
      }
      if (input.client_id !== env.KICK_CLIENT_ID || input.redirect_uri !== env.KICK_REDIRECT_URI) {
        return json({ error: "Client ID or redirect URI mismatch" }, 400, headers);
      }
      form.set("grant_type", "authorization_code");
    } else {
      if (typeof input.refresh_token !== "string" || !input.refresh_token) return json({ error: "Missing refresh_token" }, 400, headers);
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
      return json(upstream.ok ? payload : { error: payload.error_description || payload.error || "Kick token exchange failed", status: upstream.status }, upstream.ok ? 200 : upstream.status, headers);
    } catch {
      return json({ error: "Could not reach Kick OAuth." }, 502, headers);
    }
  }
};
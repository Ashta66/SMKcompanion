/**
 * SMK Companion — Kick OAuth relay + signed webhook receiver.
 * Secrets: KICK_CLIENT_ID, KICK_CLIENT_SECRET
 * KV binding: KICK_CHAT_KV
 */
const cors = origin => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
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
  // Kick's documented endpoint returns the PEM itself (text/plain).
  // Keep compatibility with JSON-wrapped responses in case the API changes.
  const body = await response.text();
  let pem = body.trim();
  try {
    const result = JSON.parse(body);
    pem = result?.data?.public_key || result?.public_key || "";
  } catch {
    // The response is the raw PEM documented by Kick.
  }
  if (typeof pem !== "string" || !pem.includes("BEGIN PUBLIC KEY")) {
    throw new Error("Kick public key response invalid");
  }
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
    // The GitHub Pages app is served from the origin (not the /SMKcompanion path).
    // Keep that production origin allowed even if the configurable variable was
    // accidentally saved with a path or trailing slash.
    const allowedOrigins = new Set([
      "https://ashta66.github.io",
      env.ALLOWED_ORIGIN
    ].filter(Boolean).map(value => { const text = String(value); return text.endsWith("/") ? text.slice(0, -1) : text; }));
    const originAllowed = !origin || allowedOrigins.has(origin);
    const corsOrigin = origin && originAllowed ? origin : "https://ashta66.github.io";
    const url = new URL(request.url);
    const headers = cors(corsOrigin);

    if (request.method === "GET" && url.pathname === "/health" && originAllowed) {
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
      const rawBody = await request.text();
      if (rawBody.length > 256000) return json({ error: "Payload too large" }, 413);
      const type = request.headers.get("Kick-Event-Type") || "";
      let payload = {};
      try { payload = JSON.parse(rawBody); } catch {}
      // Some Kick webhook setups issue a callback challenge when the URL is registered.
      // Echo only that explicit challenge event; it contains no chat data.
      if (type === "webhook_callback_verification" && typeof payload.challenge === "string") {
        console.log(JSON.stringify({ event: "kick_webhook_challenge", at: new Date().toISOString() }));
        return new Response(payload.challenge, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
      }
      let valid = false;
      try { valid = await verifyKick(request, rawBody); } catch (error) {
        console.log(JSON.stringify({ event: "kick_webhook_verify_error", type, message: String(error?.message || error) }));
      }
      if (!valid) {
        console.log(JSON.stringify({ event: "kick_webhook_rejected", type, hasMessageId: Boolean(request.headers.get("Kick-Event-Message-Id")), hasSignature: Boolean(request.headers.get("Kick-Event-Signature")) }));
        return json({ error: "Invalid webhook signature or timestamp" }, 401);
      }
      const id = request.headers.get("Kick-Event-Message-Id");
      if (type !== "chat.message.sent") {
        console.log(JSON.stringify({ event: "kick_webhook_ignored", type }));
        return json({ ok: true, ignored: true });
      }
      const message = payload?.message && typeof payload.message === "object" ? payload.message : payload;
      const sender = message?.sender || payload?.sender;
      const content = typeof message?.content === "string" ? message.content : payload?.content;
      const messageId = message?.message_id || payload?.message_id || id;
      if (!payload || typeof payload !== "object" || !sender || typeof sender.username !== "string" || typeof content !== "string") {
        console.log(JSON.stringify({ event: "kick_webhook_bad_payload", type, keys: Object.keys(payload || {}) }));
        return json({ error: "Unexpected chat payload" }, 400);
      }
      const normalizedPayload = { ...payload, message_id: messageId, sender, content };
      const item = {
        id,
        receivedAt: Date.now(),
        platform: "Kick",
        eventType: type,
        payload: normalizedPayload
      };
      console.log(JSON.stringify({ event: "kick_chat_stored", id, sender: sender.username, at: new Date(item.receivedAt).toISOString() }));
      if (!env.KICK_CHAT_DB) return json({ error: "Kick chat database is not configured" }, 503);
      // D1's PRIMARY KEY on id handles deduplication without consuming KV write quota.
      await env.KICK_CHAT_DB.prepare(
        "INSERT OR IGNORE INTO kick_messages (id, received_at, item_json) VALUES (?, ?, ?)"
      ).bind(id, item.receivedAt, JSON.stringify(item)).run();
      return json({ ok: true });
    }

    if (!originAllowed) return new Response("Origin not allowed", { status: 403, headers });
    if (request.method === "OPTIONS") return new Response(null, { headers });
    // Private SMK Companion backup sync. Access is protected by a random client-held key.
    if (url.pathname === "/sync" && (request.method === "GET" || request.method === "POST")) {
      if (!env.KICK_CHAT_KV) return json({ error: "Sync storage is not configured" }, 503, headers);
      const authorization = request.headers.get("Authorization") || "";
      const match = authorization.match(/^Bearer\s+([a-f0-9]{64})$/i);
      if (!match) return json({ error: "A valid private sync code is required." }, 401, headers);
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(match[1].toLowerCase()));
      const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      const key = "sync:" + hash;
      if (request.method === "GET") {
        const saved = await env.KICK_CHAT_KV.get(key);
        return json({ ok: true, backup: saved ? JSON.parse(saved) : null }, 200, headers);
      }
      const raw = await request.text();
      if (raw.length > 5 * 1024 * 1024) return json({ error: "Backup too large (5 MiB maximum)." }, 413, headers);
      let input;
      try { input = JSON.parse(raw); } catch { return json({ error: "Invalid JSON backup." }, 400, headers); }
      const backup = input?.backup;
      if (!backup || backup.format !== "SMKcompanion-encrypted-v1" ||
          !Number.isFinite(Number(backup.updatedAt)) ||
          typeof backup.iv !== "string" || !/^[a-f0-9]{24}$/i.test(backup.iv) ||
          typeof backup.ciphertext !== "string" || backup.ciphertext.length < 24 ||
          backup.ciphertext.length > 7 * 1024 * 1024) {
        return json({ error: "Invalid encrypted SMK Companion backup format." }, 400, headers);
      }
      // The Worker stores ciphertext only. The sync code never leaves the browser.
      await env.KICK_CHAT_KV.put(key, JSON.stringify(backup));
      return json({ ok: true, updatedAt: backup.updatedAt }, 200, headers);
    }

    if (request.method === "GET" && url.pathname === "/kick/messages") {
      if (!env.KICK_CHAT_DB) return json({ error: "Chat database is not configured" }, 503, headers);
      const after = Math.max(0, Number(url.searchParams.get("after") || 0));
      try {
        // D1 provides indexed, cursor-based reads without consuming KV list() quotas.
        const result = await env.KICK_CHAT_DB.prepare(
          "SELECT item_json FROM kick_messages WHERE received_at > ? ORDER BY received_at DESC LIMIT 200"
        ).bind(after).all();
        const rows = Array.isArray(result?.results) ? result.results : [];
        const messages = rows.map(row => {
          try { return JSON.parse(row.item_json); }
          catch { return null; }
        }).filter(Boolean).sort((a, b) => a.receivedAt - b.receivedAt);
        return json({
          messages,
          diagnostics: {
            storage: "D1",
            fetchedCount: messages.length,
            lastReceivedAt: messages.length ? messages[messages.length - 1].receivedAt : null,
            workerTime: Date.now(),
            origin: request.headers.get("Origin") || null
          }
        }, 200, headers);
      } catch (error) {
        const message = String(error?.message || error).slice(0, 240);
        console.log(JSON.stringify({ event: "kick_messages_read_error", stage: "d1_query", message }));
        return json({
          error: "Unable to read Kick chat database",
          diagnostics: { storage: "D1", failedStage: "query", reason: message, workerTime: Date.now() }
        }, 500, headers);
      }
    }

    if (request.method === "POST" && url.pathname === "/kick/send") {
      let input;
      try { input = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400, headers); }
      const authorization = request.headers.get("Authorization") || "";
      if (!/^Bearer\s+\S+$/i.test(authorization)) return json({ error: "A Kick user access token is required." }, 401, headers);
      const broadcasterId = Number(input.broadcaster_user_id);
      const content = typeof input.content === "string" ? input.content.trim() : "";
      if (!Number.isSafeInteger(broadcasterId) || broadcasterId <= 0 || !/^(?:!(?:buisson|cueillir|recolter|pecher|traire|miner|dodo|danse|jesus|sac|inventaire|mat[eé]riaux|trukemons?)|!fouet\s+barbe|!etoileninja\s+barbe)$/i.test(content)) return json({ error: "Invalid harvest command or broadcaster ID." }, 400, headers);
      try {
        const upstream = await fetch("https://api.kick.com/public/v1/chat", {
          method: "POST",
          headers: { "Authorization": authorization, "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({ type: "user", broadcaster_user_id: broadcasterId, content })
        });
        const payload = await upstream.json().catch(() => ({}));
        if (upstream.status === 401) {
          let tokenInfo = null;
          try {
            const check = await fetch("https://id.kick.com/oauth/token/introspect", {
              method: "POST",
              headers: { "Authorization": authorization, "Accept": "application/json" }
            });
            const checked = await check.json().catch(() => ({}));
            tokenInfo = checked.data || checked;
          } catch {}
          const active = tokenInfo?.active === true;
          const scopes = typeof tokenInfo?.scope === "string" ? tokenInfo.scope.split(/\s+/).filter(Boolean) : [];
          const hasChatWrite = scopes.includes("chat:write");
          let reason = "Kick a refusé le jeton (401).";
          if (tokenInfo?.active === false) reason = "Le jeton utilisateur Kick est expiré, révoqué ou invalide. Déconnecte puis reconnecte Kick.";
          else if (active && !hasChatWrite) reason = "Le jeton Kick est valide, mais l’autorisation chat:write manque. Il faut autoriser cette permission dans l’application Kick puis reconnecter le compte.";
          else if (active && hasChatWrite) reason = "Le jeton Kick est actif et possède chat:write, mais l’API refuse l’envoi. Vérification du type de jeton et du compte nécessaire.";
          return json({ error: reason, diagnostics: { active: tokenInfo?.active ?? null, tokenType: tokenInfo?.token_type ?? null, scopes, clientMatches: tokenInfo?.client_id ? tokenInfo.client_id === env.KICK_CLIENT_ID : null, kickMessage: payload.message || payload.error || null } }, 401, headers);
        }
        return json(upstream.ok ? payload : { error: payload.message || "Kick chat send failed.", details: payload }, upstream.status, headers);
      } catch {
        return json({ error: "Could not reach Kick chat API." }, 502, headers);
      }
    }
    if (request.method === "POST" && url.pathname === "/kick/subscribe") {
      let input;
      try { input = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400, headers); }
      const slug = typeof input.channel_slug === "string" ? input.channel_slug.trim().toLowerCase() : "";
      if (!/^[a-z0-9_]{1,25}$/.test(slug)) return json({ error: "A valid Kick channel slug is required." }, 400, headers);
      if (!env.KICK_CLIENT_ID || !env.KICK_CLIENT_SECRET) return json({ error: "Kick app credentials are not configured." }, 503, headers);
      try {
        // App access tokens are the correct grant for subscribing to a channel
        // other than the OAuth user who linked the companion.
        const tokenResponse = await fetch("https://id.kick.com/oauth/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json" },
          body: new URLSearchParams({
            grant_type: "client_credentials",
            client_id: env.KICK_CLIENT_ID,
            client_secret: env.KICK_CLIENT_SECRET
          })
        });
        const tokenPayload = await tokenResponse.json().catch(() => ({}));
        if (!tokenResponse.ok || typeof tokenPayload.access_token !== "string") {
          return json({ error: "Could not obtain a Kick app access token.", details: tokenPayload }, tokenResponse.status || 502, headers);
        }
        const appToken = tokenPayload.access_token;
        const channelUrl = new URL("https://api.kick.com/public/v1/channels");
        channelUrl.searchParams.set("slug", slug);
        const channelResponse = await fetch(channelUrl, {
          headers: { "Authorization": "Bearer " + appToken, "Accept": "application/json" }
        });
        const channelPayload = await channelResponse.json().catch(() => ({}));
        if (!channelResponse.ok) {
          return json({ error: "Could not resolve the requested Kick channel.", details: channelPayload }, channelResponse.status, headers);
        }
        const channel = Array.isArray(channelPayload.data) ? channelPayload.data[0] : null;
        const broadcasterId = channel?.broadcaster_user_id ?? channel?.user_id ?? channel?.id;
        if (!broadcasterId) {
          return json({ error: "Kick did not return a broadcaster ID for channel @" + slug + ".", details: channelPayload }, 404, headers);
        }

        // Read and normalize the subscription list. Kick has recently returned HTTP 200
        // for some chat subscriptions that never appear in GET; do not treat POST alone as proof.
        const listSubscriptions = async () => {
          const listUrl = new URL("https://api.kick.com/public/v1/events/subscriptions");
          listUrl.searchParams.set("broadcaster_user_id", String(broadcasterId));
          const response = await fetch(listUrl, {
            headers: { "Authorization": "Bearer " + appToken, "Accept": "application/json" }
          });
          const payload = await response.json().catch(() => ({}));
          const rows = Array.isArray(payload.data) ? payload.data :
            Array.isArray(payload.data?.data) ? payload.data.data : [];
          const matches = rows.filter(item =>
            Number(item.broadcaster_user_id ?? item.broadcaster?.user_id) === Number(broadcasterId) &&
            (item.event === "chat.message.sent" || item.name === "chat.message.sent" || item.event_type === "chat.message.sent") &&
            Number(item.version) === 1 &&
            (!item.method || String(item.method).toLowerCase() === "webhook")
          );
          return { ok: response.ok, status: response.status, matches, rowCount: rows.length, error: response.ok ? null : "HTTP " + response.status };
        };

        let listCheck = { checked: false, error: null, status: null, rowCount: null };
        let existing = [];
        try {
          const check = await listSubscriptions();
          listCheck = { checked: check.ok, error: check.error, status: check.status, rowCount: check.rowCount };
          existing = check.matches;
        } catch {
          listCheck.error = "Subscription listing could not be reached.";
        }

        let subscriptionPayload = null;
        let alreadyPresent = existing.length > 0;
        if (!alreadyPresent) {
          const subscribeResponse = await fetch("https://api.kick.com/public/v1/events/subscriptions", {
            method: "POST",
            headers: { "Authorization": "Bearer " + appToken, "Content-Type": "application/json", "Accept": "application/json" },
            body: JSON.stringify({
              broadcaster_user_id: Number(broadcasterId),
              events: [{ name: "chat.message.sent", version: 1 }],
              method: "webhook"
            })
          });
          subscriptionPayload = await subscribeResponse.json().catch(() => ({}));
          if (!subscribeResponse.ok) {
            return json({
              error: subscriptionPayload.message || "Kick subscription failed.",
              details: subscriptionPayload,
              channel: { slug, broadcaster_user_id: broadcasterId, name: channel?.slug || slug },
              diagnostics: { createStatus: subscribeResponse.status, listing: listCheck }
            }, subscribeResponse.status, headers);
          }

          // Kick has a documented/reported failure mode where POST returns 200 and
          // an ID, but the subscription is absent from GET and no webhook is delivered.
          // Recheck with bounded backoff; never label this state as activated.
          let verified = [];
          const verification = [];
          for (const delay of [1000, 3000, 7000]) {
            await new Promise(resolve => setTimeout(resolve, delay));
            try {
              const check = await listSubscriptions();
              verification.push({ status: check.status, rowCount: check.rowCount, matching: check.matches.length });
              if (check.matches.length) {
                verified = check.matches;
                break;
              }
            } catch {
              verification.push({ status: null, error: "listing unavailable" });
            }
          }
          if (!verified.length) {
            return json({
              ok: true,
              accepted: false,
              error: "Kick a répondu positivement à la création, mais l'abonnement chat n'apparaît pas dans la liste officielle. Aucun webhook ne peut être considéré comme actif.",
              channel: { slug, broadcaster_user_id: broadcasterId, name: channel?.slug || slug },
              subscription: subscriptionPayload,
              diagnostics: {
                createStatus: subscribeResponse.status,
                listingBeforeCreate: listCheck,
                verification,
                likelyCause: "Kick API subscription persistence/listing issue or app-level restriction"
              }
            }, 200, headers);
          }
          existing = verified;
        }

        const returnedIds = [];
        const collectIds = value => {
          if (!value || typeof value !== "object") return;
          if (typeof value.subscription_id === "string") returnedIds.push(value.subscription_id);
          if (typeof value.id === "string" && /^[0-9A-HJKMNP-TV-Z]{20,30}$/.test(value.id)) returnedIds.push(value.id);
          if (Array.isArray(value)) value.forEach(collectIds);
          else Object.values(value).forEach(collectIds);
        };
        collectIds(subscriptionPayload);
        collectIds(existing);
        return json({
          ok: true,
          accepted: true,
          verified: true,
          alreadyPresent,
          channel: { slug, broadcaster_user_id: broadcasterId, name: channel?.slug || slug },
          subscriptionIds: [...new Set(returnedIds)],
          listing: listCheck,
          subscription: subscriptionPayload,
          note: "Kick subscription is present in the official subscription listing. Webhook delivery is still monitored independently."
        }, 200, headers);
      } catch (error) {
        return json({ error: "Could not complete Kick app subscription.", details: String(error?.message || error) }, 502, headers);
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

/**
 * Ijmatics Email Campaign Worker
 * Cloudflare Workers module syntax. Project: ijmatics (Firestore)
 *
 * TEMPORARY SAFETY LOCK:
 * Student campaigns are paused while testing.
 * Change CAMPAIGNS_PAUSED to false ONLY after reviewing all pending campaigns.
 *
 * Required Production secrets/vars:
 * FIREBASE_SERVICE_ACCOUNT
 * BREVO_API_KEY
 * BREVO_SENDER_EMAIL
 * EMAIL_UNSUBSCRIBE_SECRET
 *
 * Optional:
 * BREVO_SENDER_NAME
 * IJMATICS_ADMIN_EMAIL
 */

const PROJECT_ID = "ijmatics";
const FIREBASE_API_KEY = "AIzaSyCaZmMIcL-Yqvf--aVfcnaaBS4mrgYTxmk";
const ADMIN_EMAIL_DEFAULT = "jahangeerahmedu@gmail.com";
const SITE_ORIGIN = "https://ijmatics.geminilaunch.org";
const WORKER_ORIGIN = "https://ijmatics-email-scheduler.jahangeerahmedu.workers.dev";
const FIRESTORE_ROOT = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const BREVO_SEND_URL = "https://api.brevo.com/v3/smtp/email";

const MAX_RECIPIENTS_PER_TICK = 20;
const RETRY_MINUTES = [1, 5, 15];

// SAFETY LOCK: Keep true during testing.
const CAMPAIGNS_PAUSED = true;

let cachedGoogleToken = null;
let cachedGoogleTokenExpiry = 0;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return cors(new Response(null, { status: 204 }), request);
    }

    try {
      if (url.pathname === "/api/campaign") {
        if (request.method !== "POST") {
          return cors(json({ error: "Method not allowed." }, 405), request);
        }

        await verifyAdmin(request, env);

        let body;
        try {
          body = await request.json();
        } catch {
          return cors(json({ error: "Invalid JSON body." }, 400), request);
        }

        if (body.action === "history") {
          const docs = await listDocuments("emailCampaigns", 100, env);
          const campaigns = docs
            .map(d => ({ id: d.id, ...d.data }))
            .sort((a, b) => millis(b.createdAt) - millis(a.createdAt))
            .slice(0, 50);

          return cors(json({ campaigns }), request);
        }

        // Admin-only test email. Does not create a student campaign.
        if (body.action === "test") {
          if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) {
            return cors(json({
              error: "Brevo configuration is incomplete. Check the API key and verified sender."
            }, 503), request);
          }

          const adminEmail = String(
            env.IJMATICS_ADMIN_EMAIL || ADMIN_EMAIL_DEFAULT
          ).trim().toLowerCase();

          const subject = String(
            body.subject || "Ijmatics email configuration test"
          ).trim().slice(0, 150);

          const message = String(
            body.message || "This is a test email from Ijmatics. No students were contacted."
          ).trim().slice(0, 10000);

          const response = await fetch(BREVO_SEND_URL, {
            method: "POST",
            headers: {
              "api-key": env.BREVO_API_KEY,
              accept: "application/json",
              "content-type": "application/json"
            },
            body: JSON.stringify({
              sender: {
                email: env.BREVO_SENDER_EMAIL,
                name: env.BREVO_SENDER_NAME || "Ijmatics"
              },
              to: [{ email: adminEmail }],
              subject: `[TEST] ${subject}`,
              textContent:
                `${message}\n\nThis was an administrator-only configuration test. No student campaign was created.`
            })
          });

          const responseText = await response.text();
          let result = {};

          try {
            result = responseText ? JSON.parse(responseText) : {};
          } catch {}

          if (!response.ok) {
            return cors(json({
              error: `Brevo rejected the test email (HTTP ${response.status}): ${String(result.message || result.code || responseText).slice(0, 250)}`
            }, 502), request);
          }

          return cors(json({
            ok: true,
            recipient: adminEmail,
            providerMessageId: result.messageId || null,
            note: "Brevo accepted the test email; check the admin inbox and spam folder."
          }), request);
        }

        if (body.action === "create") {
          // Block all new student campaigns while the safety lock is active.
          if (CAMPAIGNS_PAUSED) {
            return cors(json({
              error: "Student email campaigns are temporarily paused while existing campaigns are reviewed. Administrator-only test emails remain available."
            }, 503), request);
          }

          const subject = String(body.subject || "").trim().slice(0, 150);
          const message = String(body.message || "").trim().slice(0, 10000);
          const rawDelay = body.delaySeconds === undefined
            ? 0
            : Number(body.delaySeconds);

          if (!subject || !message) {
            return cors(json({
              error: "Enter both an email subject and message."
            }, 400), request);
          }

          if (!Number.isFinite(rawDelay) || rawDelay < 0 || rawDelay > 30 * 24 * 3600) {
            return cors(json({
              error: "Waiting time must be between 0 and 30 days."
            }, 400), request);
          }

          if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL || !env.EMAIL_UNSUBSCRIBE_SECRET) {
            return cors(json({
              error: "Email configuration is incomplete. Check the Cloudflare secrets and sender settings."
            }, 503), request);
          }

          const now = Date.now();
          const id = crypto.randomUUID();

          const data = {
            subject,
            message,
            delaySeconds: Math.floor(rawDelay),
            sendAfter: new Date(now + Math.floor(rawDelay) * 1000),
            createdAt: new Date(now),
            updatedAt: new Date(now),
            createdBy: "Ijmatics admin",
            status: "scheduled",
            recipientsInitialized: false,
            recipientCount: 0,
            acceptedCount: 0,
            sentCount: 0,
            failedCount: 0,
            pendingCount: 0,
            skippedCount: 0
          };

          await createDocument(`emailCampaigns/${id}`, data, env);

          if (rawDelay === 0) {
            ctx.waitUntil(processCampaign(id, env));
          }

          const latest = await getDocument(`emailCampaigns/${id}`, env);

          return cors(json({
            ok: true,
            campaign: { id, ...(latest?.data || data) }
          }), request);
        }

        return cors(json({ error: "Unknown campaign action." }, 400), request);
      }

      if (url.pathname === "/unsubscribe") {
        if (request.method === "GET") {
          const uid = url.searchParams.get("uid") || "";
          const token = url.searchParams.get("token") || "";

          if (!uid || !await verifyUnsubscribeToken(uid, token, env)) {
            return html("Invalid unsubscribe link", "This link is invalid or expired.", 400);
          }

          return new Response(unsubscribePage(uid, token), {
            headers: {
              "content-type": "text/html; charset=utf-8",
              "cache-control": "no-store"
            }
          });
        }

        if (request.method === "POST") {
          const form = await request.formData();
          const uid = String(form.get("uid") || "");
          const token = String(form.get("token") || "");

          if (!uid || !await verifyUnsubscribeToken(uid, token, env)) {
            return html("Invalid unsubscribe link", "This link is invalid or expired.", 400);
          }

          await patchDocument(`users/${uid}`, {
            emailMarketingOptOut: true,
            emailUnsubscribed: true,
            emailUnsubscribedAt: new Date()
          }, env);

          return html(
            "You are unsubscribed",
            "You will no longer receive optional Ijmatics announcement emails."
          );
        }

        return html("Method not allowed", "Please use the unsubscribe form.", 405);
      }

      if (url.pathname === "/health") {
        return cors(json({
          ok: true,
          service: "ijmatics-email-scheduler"
        }), request);
      }

      return cors(json({ error: "Not found." }, 404), request);

    } catch (error) {
      console.error("Worker request error", error);
      const status = error.status || 500;

      return cors(json({
        error: status >= 500
          ? "Email service request failed. Check Cloudflare Worker logs."
          : error.message
      }, status), request);
    }
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runScheduler(env));
  }
};

function cors(response, request) {
  const origin = request.headers.get("Origin") || "";
  const allowed =
    origin === SITE_ORIGIN ||
    origin === "https://www.ijmatics.geminilaunch.org";

  const headers = new Headers(response.headers);

  if (allowed) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    headers.set("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  }

  headers.set("Cache-Control", "no-store");

  return new Response(response.body, {
    status: response.status,
    headers
  });
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });
}

function html(title, message, status = 200) {
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);

  return new Response(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle}</title></head><body style="font-family:Arial,sans-serif;max-width:520px;margin:40px auto;padding:20px;line-height:1.6"><h2>${safeTitle}</h2><p>${safeMessage}</p></body></html>`,
    {
      status,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store"
      }
    }
  );
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function unsubscribePage(uid, token) {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ijmatics email preferences</title></head><body style="font-family:Arial,sans-serif;max-width:520px;margin:40px auto;padding:20px;line-height:1.6"><h2>Ijmatics email preferences</h2><p>Choose whether to stop receiving optional Ijmatics announcement emails.</p><form method="post" action="/unsubscribe"><input type="hidden" name="uid" value="${escapeHtml(uid)}"><input type="hidden" name="token" value="${escapeHtml(token)}"><button style="padding:12px 18px;background:#007b83;color:white;border:0;border-radius:8px">Unsubscribe from optional emails</button></form></body></html>`;
}

// Firebase admin REST authentication.
function b64url(input) {
  const bytes = typeof input === "string"
    ? new TextEncoder().encode(input)
    : input;

  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function pemToBytes(pem) {
  const base64 = pem.replace(
    /-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,
    ""
  );

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

async function googleAccessToken(env) {
  if (cachedGoogleToken && Date.now() < cachedGoogleTokenExpiry - 60000) {
    return cachedGoogleToken;
  }

  if (!env.FIREBASE_SERVICE_ACCOUNT) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT secret is missing.");
  }

  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);

  if (!sa.client_email || !sa.private_key) {
    throw new Error("Firebase service-account secret is not valid JSON credentials.");
  }

  const now = Math.floor(Date.now() / 1000);

  const header = b64url(JSON.stringify({
    alg: "RS256",
    typ: "JWT"
  }));

  const claim = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: OAUTH_TOKEN_URL,
    iat: now,
    exp: now + 3600
  }));

  const unsigned = `${header}.${claim}`;

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToBytes(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned)
  );

  const assertion = `${unsigned}.${b64url(new Uint8Array(signature))}`;

  const response = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok || !payload.access_token) {
    throw new Error(`Google token exchange failed (${response.status}).`);
  }

  cachedGoogleToken = payload.access_token;
  cachedGoogleTokenExpiry =
    Date.now() + Number(payload.expires_in || 3600) * 1000;

  return cachedGoogleToken;
}

const TYPE_MAP = {
  stringValue: v => v,
  integerValue: v => Number(v),
  doubleValue: v => Number(v),
  booleanValue: v => v,
  nullValue: () => null,
  timestampValue: v => v,
  referenceValue: v => v,
  arrayValue: v => (v.values || []).map(decodeValue),
  mapValue: v => decodeFields(v.fields || {})
};

function decodeValue(value) {
  const key = Object.keys(value || {})[0];
  return key ? TYPE_MAP[key]?.(value[key]) : null;
}

function decodeFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields || {})) {
    out[k] = decodeValue(v);
  }
  return out;
}

function encodeValue(value) {
  if (value === null || value === undefined) {
    return { nullValue: null };
  }

  if (typeof value === "string") {
    return { stringValue: value };
  }

  if (typeof value === "boolean") {
    return { booleanValue: value };
  }

  if (typeof value === "number") {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }

  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(encodeValue) } };
  }

  if (typeof value === "object") {
    if (value instanceof Date) {
      return { timestampValue: value.toISOString() };
    }

    return { mapValue: { fields: encodeFields(value) } };
  }

  return { stringValue: String(value) };
}

function encodeFields(data) {
  const fields = {};

  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) fields[k] = encodeValue(v);
  }

  return fields;
}

function millis(v) {
  if (!v) return 0;
  const n = Date.parse(v);
  return Number.isFinite(n) ? n : 0;
}

function docUrl(path) {
  return `${FIRESTORE_ROOT}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

async function firestoreFetch(path, env, options = {}) {
  const token = await googleAccessToken(env);

  const response = await fetch(
    path.startsWith("https://") ? path : docUrl(path),
    {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.headers || {})
      }
    }
  );

  const text = await response.text();
  let data = {};

  try {
    data = text ? JSON.parse(text) : {};
  } catch {}

  if (!response.ok) {
    const error = new Error(
      data.error?.message || `Firestore request failed (${response.status}).`
    );

    error.status = response.status;
    error.firestoreBody = data;
    throw error;
  }

  return data;
}

async function getDocument(path, env) {
  try {
    const raw = await firestoreFetch(path, env);

    return {
      name: raw.name,
      updateTime: raw.updateTime,
      data: decodeFields(raw.fields || {})
    };
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

async function createDocument(path, data, env) {
  const url = `${docUrl(path)}?currentDocument.exists=false`;

  const raw = await firestoreFetch(url, env, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ fields: encodeFields(data) })
  });

  return {
    name: raw.name,
    updateTime: raw.updateTime,
    data: decodeFields(raw.fields || {})
  };
}

async function batchCreateDocuments(items, env) {
  // Firestore batchWrite supports up to 500 writes per request.
  for (let i = 0; i < items.length; i += 400) {
    const chunk = items.slice(i, i + 400);

    const writes = chunk.map(({ path, data }) => ({
      update: {
        // IMPORTANT: Firestore batchWrite needs a resource name,
        // NOT a complete HTTPS URL.
        name: `projects/${PROJECT_ID}/databases/(default)/documents/${path.split("/").map(encodeURIComponent).join("/")}`,
        fields: encodeFields(data)
      },
      currentDocument: { exists: false }
    }));

    const raw = await firestoreFetch(
      `${FIRESTORE_ROOT}:batchWrite`,
      env,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ writes })
      }
    );

    const statuses = raw.status || [];

    for (let j = 0; j < statuses.length; j++) {
      const code = Number(statuses[j].code || 0);

      if (code !== 0 && code !== 6 && code !== 9) {
        throw new Error(`Firestore batch write failed with status ${code}.`);
      }
    }
  }
}

async function patchDocument(path, data, env, updateTime = null, deleteFields = []) {
  const mask = [...new Set([...Object.keys(data), ...deleteFields])];
  const params = new URLSearchParams();

  for (const f of mask) {
    params.append("updateMask.fieldPaths", f);
  }

  if (updateTime) {
    params.set("currentDocument.updateTime", updateTime);
  }

  const url = `${docUrl(path)}?${params.toString()}`;

  const raw = await firestoreFetch(url, env, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ fields: encodeFields(data) })
  });

  return {
    name: raw.name,
    updateTime: raw.updateTime,
    data: decodeFields(raw.fields || {})
  };
}

async function listDocuments(collectionPath, pageSize = 1000, env) {
  const all = [];
  let token = "";

  do {
    const params = new URLSearchParams({
      pageSize: String(pageSize)
    });

    if (token) params.set("pageToken", token);

    const raw = await firestoreFetch(
      `${docUrl(collectionPath)}?${params.toString()}`,
      env
    );

    for (const d of raw.documents || []) {
      const id = d.name.split("/").pop();

      all.push({
        id,
        updateTime: d.updateTime,
        data: decodeFields(d.fields || {})
      });
    }

    token = raw.nextPageToken || "";
  } while (token);

  return all;
}

async function verifyAdmin(request, env) {
  const match = /^Bearer\s+(.+)$/i.exec(
    request.headers.get("Authorization") || ""
  );

  if (!match) {
    const e = new Error("Sign in as the Ijmatics administrator.");
    e.status = 401;
    throw e;
  }

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_API_KEY}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken: match[1] })
    }
  );

  const data = await response.json().catch(() => ({}));
  const user = data.users?.[0];

  const adminEmail = String(
    env.IJMATICS_ADMIN_EMAIL || ADMIN_EMAIL_DEFAULT
  ).toLowerCase();

  if (
    !response.ok ||
    !user ||
    user.emailVerified !== true ||
    String(user.email || "").toLowerCase() !== adminEmail
  ) {
    const e = new Error(
      "Administrator access denied. Use the verified Ijmatics admin account."
    );

    e.status = 403;
    throw e;
  }
}

async function hmacHex(value, env) {
  if (!env.EMAIL_UNSUBSCRIBE_SECRET) {
    throw new Error("EMAIL_UNSUBSCRIBE_SECRET secret is missing.");
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.EMAIL_UNSUBSCRIBE_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(String(value))
  );

  return [...new Uint8Array(sig)]
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}

async function verifyUnsubscribeToken(uid, token, env) {
  if (
    !/^[A-Za-z0-9_-]{8,128}$/.test(uid) ||
    !/^[a-f0-9]{64}$/i.test(token)
  ) {
    return false;
  }

  const expected = await hmacHex(uid, env);
  let diff = 0;

  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ token.toLowerCase().charCodeAt(i);
  }

  return diff === 0;
}

async function runScheduler(env) {
  // Safety lock blocks scheduled campaign processing.
  if (CAMPAIGNS_PAUSED) return;

  const campaigns = await listDocuments("emailCampaigns", 1000, env);
  const now = Date.now();

  const due = campaigns
    .filter(c =>
      ["scheduled", "preparing", "sending"].includes(c.data.status) &&
      millis(c.data.sendAfter) <= now
    )
    .slice(0, 10);

  for (const campaign of due) {
    try {
      await processCampaign(campaign.id, env);
    } catch (e) {
      console.error(`Campaign ${campaign.id} processing error`, e);
    }
  }
}

async function processCampaign(campaignId, env) {
  // Also blocks immediate sends triggered by ctx.waitUntil().
  if (CAMPAIGNS_PAUSED) return;

  const path = `emailCampaigns/${campaignId}`;
  let campaignDoc = await getDocument(path, env);

  if (!campaignDoc) return;

  const c = campaignDoc.data;

  if (
    !["scheduled", "preparing", "sending"].includes(c.status) ||
    millis(c.sendAfter) > Date.now()
  ) {
    return;
  }

  if (millis(c.workerLockUntil) > Date.now()) return;

  try {
    campaignDoc = await patchDocument(
      path,
      {
        workerLockUntil: new Date(Date.now() + 90000),
        updatedAt: new Date()
      },
      env,
      campaignDoc.updateTime
    );
  } catch (e) {
    if (e.status === 409 || e.status === 400) return;
    throw e;
  }

  try {
    let campaign = (await getDocument(path, env))?.data;

    if (!campaign) return;

    if (!campaign.recipientsInitialized) {
      await patchDocument(path, {
        status: "preparing",
        updatedAt: new Date()
      }, env);

      await prepareRecipients(campaignId, env);
    }

    campaign = (await getDocument(path, env))?.data;

    if (
      !campaign ||
      ["completed_no_recipients", "sent", "completed_with_errors"].includes(campaign.status)
    ) {
      return;
    }

    const recipients = await listDocuments(`${path}/recipients`, 1000, env);

    for (const stale of recipients.filter(r =>
      r.data.status === "sending" &&
      millis(r.data.lockUntil) > 0 &&
      millis(r.data.lockUntil) <= Date.now()
    )) {
      try {
        await patchDocument(
          `${path}/recipients/${stale.id}`,
          {
            status: "uncertain",
            uncertainAt: new Date(),
            lastError: "Previous sending attempt ended without a recorded provider response; review before retrying.",
            updatedAt: new Date()
          },
          env,
          stale.updateTime,
          ["lockUntil", "nextAttemptAt"]
        );
      } catch {}
    }

    const dueRecipients = recipients
      .filter(r =>
        ["queued", "retry_wait"].includes(r.data.status) &&
        millis(r.data.nextAttemptAt) <= Date.now()
      )
      .slice(0, MAX_RECIPIENTS_PER_TICK);

    for (const item of dueRecipients) {
      const recipient = await claimRecipient(
        `${path}/recipients/${item.id}`,
        env
      );

      if (!recipient) continue;

      await sendRecipient(campaignId, campaign, recipient, env);
    }

    await refreshCounts(campaignId, env);

  } finally {
    const latest = await getDocument(path, env);

    if (latest?.data.workerLockUntil) {
      try {
        await patchDocument(
          path,
          {},
          env,
          latest.updateTime,
          ["workerLockUntil"]
        );
      } catch (e) {
        console.error("Could not release campaign lock", e);
      }
    }
  }
}

async function prepareRecipients(campaignId, env) {
  const campaignPath = `emailCampaigns/${campaignId}`;
  const current = await getDocument(campaignPath, env);

  if (!current || current.data.recipientsInitialized) return;

  const users = await listDocuments("users", 1000, env);

  const eligible = users.filter(({ data: u }) =>
    (u.role || "student") === "student" &&
    (u.status || "active") === "active" &&
    u.emailMarketingOptOut !== true &&
    u.emailUnsubscribed !== true
  );

  const writes = [];

  for (const user of eligible) {
    const email = String(user.data.email || "")
      .trim()
      .toLowerCase();

    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    const recipientPath = `${campaignPath}/recipients/${user.id}`;

    const record = {
      uid: user.id,
      email,
      displayName: String(
        user.data.displayName || user.data.publicName || ""
      ).slice(0, 100),
      status: valid ? "queued" : "failed",
      attempts: 0,
      ...(valid
        ? { nextAttemptAt: new Date() }
        : {
            failedAt: new Date(),
            lastError: "Student account has no valid email address."
          }),
      idempotencyKey: await sha256Uuid(`${campaignId}:${user.id}`),
      createdAt: new Date()
    };

    writes.push({
      path: recipientPath,
      data: record
    });
  }

  if (writes.length) {
    await batchCreateDocuments(writes, env);
  }

  const allRecipients = await listDocuments(
    `${campaignPath}/recipients`,
    1000,
    env
  );

  await patchDocument(campaignPath, {
    recipientsInitialized: true,
    recipientCount: allRecipients.length,
    pendingCount: allRecipients.filter(r =>
      ["queued", "retry_wait", "sending"].includes(r.data.status)
    ).length,
    acceptedCount: 0,
    failedCount: allRecipients.filter(r =>
      r.data.status === "failed"
    ).length,
    status: allRecipients.length
      ? "sending"
      : "completed_no_recipients",
    recipientsPreparedAt: new Date(),
    updatedAt: new Date()
  }, env);
}

async function claimRecipient(path, env) {
  const doc = await getDocument(path, env);

  if (!doc) return null;

  const d = doc.data;
  const now = Date.now();

  if (
    !["queued", "retry_wait"].includes(d.status) ||
    millis(d.nextAttemptAt) > now
  ) {
    return null;
  }

  const attempts = Number(d.attempts || 0) + 1;

  try {
    await patchDocument(
      path,
      {
        status: "sending",
        attempts,
        lockUntil: new Date(now + 120000),
        lastAttemptAt: new Date(),
        updatedAt: new Date()
      },
      env,
      doc.updateTime
    );

    return {
      ...d,
      attempts,
      _path: path
    };

  } catch (e) {
    if (e.status === 409 || e.status === 400) return null;
    throw e;
  }
}

async function sendRecipient(campaignId, campaign, recipient, env) {
  const path = recipient._path;

  try {
    const latest = await getDocument(`users/${recipient.uid}`, env);
    const u = latest?.data || {};

    if (
      !latest ||
      (u.role && u.role !== "student") ||
      (u.status && u.status !== "active") ||
      u.emailMarketingOptOut === true ||
      u.emailUnsubscribed === true
    ) {
      await patchDocument(
        path,
        {
          status: "skipped",
          skippedAt: new Date(),
          lastError: "Recipient is no longer eligible or has unsubscribed.",
          updatedAt: new Date()
        },
        env,
        null,
        ["lockUntil", "nextAttemptAt"]
      );

      return;
    }

    const token = await hmacHex(recipient.uid, env);

    const unsubscribe =
      `${WORKER_ORIGIN.replace(/\/$/, "")}/unsubscribe?uid=${encodeURIComponent(recipient.uid)}&token=${token}`;

    const textContent =
      `${campaign.message}\n\n---\nTo stop receiving optional Ijmatics announcements, open this link:\n${unsubscribe}\n`;

    const payload = {
      sender: {
        email: env.BREVO_SENDER_EMAIL,
        name: env.BREVO_SENDER_NAME || "Ijmatics"
      },
      to: [{
        email: recipient.email,
        ...(recipient.displayName ? { name: recipient.displayName } : {})
      }],
      subject: campaign.subject,
      textContent,
      headers: {
        idempotencyKey: recipient.idempotencyKey
      }
    };

    let response;

    try {
      response = await fetch(BREVO_SEND_URL, {
        method: "POST",
        headers: {
          "api-key": env.BREVO_API_KEY,
          accept: "application/json",
          "content-type": "application/json"
        },
        body: JSON.stringify(payload)
      });

    } catch (networkError) {
      await patchDocument(
        path,
        {
          status: "uncertain",
          lastError: "Network timeout or connection failure; provider acceptance could not be confirmed. Review before retrying.",
          uncertainAt: new Date(),
          updatedAt: new Date()
        },
        env,
        null,
        ["lockUntil", "nextAttemptAt"]
      );

      return;
    }

    const responseText = await response.text();
    let result = {};

    try {
      result = responseText ? JSON.parse(responseText) : {};
    } catch {}

    if (!response.ok) {
      const message =
        `Brevo HTTP ${response.status}: ${String(result.message || result.code || responseText).slice(0, 300)}`;

      const permanent =
        response.status >= 400 &&
        response.status < 500 &&
        response.status !== 429;

      const exhausted = recipient.attempts >= 4 || permanent;

      if (exhausted) {
        await patchDocument(
          path,
          {
            status: "failed",
            failedAt: new Date(),
            lastError: message,
            updatedAt: new Date()
          },
          env,
          null,
          ["lockUntil", "nextAttemptAt"]
        );

      } else {
        const delay =
          RETRY_MINUTES[recipient.attempts - 1] || 15;

        await patchDocument(
          path,
          {
            status: "retry_wait",
            nextAttemptAt: new Date(Date.now() + delay * 60000),
            lastError: message,
            updatedAt: new Date()
          },
          env,
          null,
          ["lockUntil"]
        );
      }

      return;
    }

    await patchDocument(
      path,
      {
        status: "sent",
        providerMessageId: result.messageId || null,
        sentAt: new Date(),
        updatedAt: new Date()
      },
      env,
      null,
      ["lockUntil", "nextAttemptAt", "lastError"]
    );

  } catch (error) {
    console.error(
      `Recipient ${recipient.uid} processing error`,
      error
    );

    try {
      await patchDocument(
        path,
        {
          status: "uncertain",
          lastError: String(
            error.message || "Processing error"
          ).slice(0, 500),
          uncertainAt: new Date(),
          updatedAt: new Date()
        },
        env,
        null,
        ["lockUntil", "nextAttemptAt"]
      );

    } catch (saveError) {
      console.error("Could not save recipient error", saveError);
    }
  }
}

async function refreshCounts(campaignId, env) {
  const path = `emailCampaigns/${campaignId}`;

  const recipients = await listDocuments(
    `${path}/recipients`,
    1000,
    env
  );

  let accepted = 0;
  let failed = 0;
  let pending = 0;
  let sending = 0;
  let skipped = 0;
  let uncertain = 0;

  for (const r of recipients) {
    const s = r.data.status;

    if (s === "sent") accepted++;
    else if (s === "failed") failed++;
    else if (s === "skipped") skipped++;
    else if (s === "sending") sending++;
    else if (s === "uncertain") uncertain++;
    else pending++;
  }

  const terminal = pending === 0 && sending === 0;

  const status = terminal
    ? (
        uncertain
          ? "needs_review"
          : failed
            ? "completed_with_errors"
            : "sent"
      )
    : "sending";

  await patchDocument(path, {
    acceptedCount: accepted,
    sentCount: accepted,
    failedCount: failed,
    skippedCount: skipped,
    uncertainCount: uncertain,
    pendingCount: pending,
    status,
    updatedAt: new Date(),
    ...(terminal ? { completedAt: new Date() } : {})
  }, env);
}

async function sha256Uuid(value) {
  const digest = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(value)
    )
  );

  digest[6] = (digest[6] & 0x0f) | 0x40;
  digest[8] = (digest[8] & 0x3f) | 0x80;

  const hex = [...digest.slice(0, 16)]
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

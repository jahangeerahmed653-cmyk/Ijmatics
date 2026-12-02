from pathlib import Path

worker = r'''/**
 * IJMATICS EMAIL CAMPAIGN WORKER
 * Cloudflare Workers — Firebase Firestore + Brevo
 *
 * SAFETY:
 * - Student campaigns are LOCKED.
 * - Scheduler is LOCKED.
 * - Immediate student processing is LOCKED.
 * - Admin test email goes ONLY to:
 *   jahangeerahmed653@gmail.com
 *
 * Required Production secrets:
 * FIREBASE_SERVICE_ACCOUNT
 * BREVO_API_KEY
 * EMAIL_UNSUBSCRIBE_SECRET
 *
 * Required Production variable:
 * BREVO_SENDER_EMAIL
 *
 * Optional:
 * BREVO_SENDER_NAME
 * IJMATICS_ADMIN_EMAIL
 */

const PROJECT_ID = "ijmatics";
const FIREBASE_API_KEY = "AIzaSyCaZmMIcL-Yqvf--aVfcnaaBS4mrgYTxmk";

const ADMIN_EMAIL_DEFAULT = "jahangeerahmedu@gmail.com";
const TEST_RECIPIENT = "jahangeerahmed653@gmail.com";

const SITE_ORIGIN = "https://ijmatics.geminilaunch.org";
const WORKER_ORIGIN = "https://ijmatics-email-scheduler.jahangeerahmedu.workers.dev";

const FIRESTORE_ROOT =
  `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const BREVO_SEND_URL = "https://api.brevo.com/v3/smtp/email";

const MAX_RECIPIENTS_PER_TICK = 20;
const RETRY_MINUTES = [1, 5, 15];

// DO NOT CHANGE DURING TESTING.
const CAMPAIGNS_PAUSED = true;

let cachedGoogleToken = null;
let cachedGoogleTokenExpiry = 0;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Kept outside try so the catch block can always report the failing stage.
    let currentStage = "request";

    if (request.method === "OPTIONS") {
      return cors(new Response(null, { status: 204 }), request);
    }

    try {
      if (url.pathname === "/health") {
        return cors(json({
          ok: true,
          service: "ijmatics-email-scheduler"
        }), request);
      }

      if (url.pathname === "/api/campaign") {
        if (request.method !== "POST") {
          return cors(json({ error: "Method not allowed." }, 405), request);
        }

        currentStage = "firebase-admin-verification";
        await verifyAdmin(request, env);

        currentStage = "campaign-request-body";
        let body;

        try {
          body = await request.json();
        } catch {
          return cors(json({ error: "Invalid JSON body." }, 400), request);
        }

        // CAMPAIGN HISTORY
        if (body.action === "history") {
          currentStage = "firestore-campaign-history";
          const docs = await listDocuments("emailCampaigns", 100, env);

          const campaigns = docs
            .map(d => ({ id: d.id, ...d.data }))
            .sort((a, b) => millis(b.createdAt) - millis(a.createdAt))
            .slice(0, 50);

          return cors(json({ campaigns }), request);
        }

        // ADMIN-ONLY TEST EMAIL.
        // This never reads the student collection.
        // This never creates a student campaign.
        if (body.action === "test") {
          currentStage = "brevo-configuration";
          if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) {
            return cors(json({
              error: "Brevo configuration is incomplete. Check the API key and verified sender."
            }, 503), request);
          }

          const subject = String(
            body.subject || "Ijmatics email configuration test"
          ).trim().slice(0, 150);

          const message = String(
            body.message ||
            "This is a test email from Ijmatics. No students were contacted."
          ).trim().slice(0, 10000);

          if (!subject || !message) {
            return cors(json({
              error: "Test subject and message cannot be empty."
            }, 400), request);
          }

          currentStage = "brevo-send";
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
              to: [{ email: TEST_RECIPIENT }],
              subject: `[IJMATICS TEST] ${subject}`,
              textContent:
                `${message}\n\n` +
                "This is an administrator-only test email.\n" +
                "No student campaign was created."
            })
          });

          currentStage = "brevo-response";
          const responseText = await response.text();
          let result = {};

          try {
            result = responseText ? JSON.parse(responseText) : {};
          } catch {}

          if (!response.ok) {
            return cors(json({
              error:
                `Brevo rejected the test email (HTTP ${response.status}): ` +
                String(
                  result.message || result.code || responseText
                ).slice(0, 250)
            }, 502), request);
          }

          return cors(json({
            ok: true,
            recipient: TEST_RECIPIENT,
            providerMessageId: result.messageId || null,
            note:
              "Brevo accepted the test email. Check the test recipient's inbox and spam folder."
          }), request);
        }

        // STUDENT CAMPAIGN CREATION IS BLOCKED.
        if (body.action === "create") {
          if (CAMPAIGNS_PAUSED) {
            return cors(json({
              error:
                "Student campaigns are temporarily paused. " +
                "Administrator-only test emails remain available."
            }, 503), request);
          }

          // This branch remains disabled while CAMPAIGNS_PAUSED is true.
          return cors(json({
            error: "Student campaigns are disabled during testing."
          }, 503), request);
        }

        return cors(json({
          error: "Unknown campaign action."
        }, 400), request);
      }

      // UNSUBSCRIBE
      if (url.pathname === "/unsubscribe") {
        if (request.method === "GET") {
          currentStage = "unsubscribe-token-verification";
          const uid = url.searchParams.get("uid") || "";
          const token = url.searchParams.get("token") || "";

          if (!uid || !await verifyUnsubscribeToken(uid, token, env)) {
            return html(
              "Invalid unsubscribe link",
              "This link is invalid or expired.",
              400
            );
          }

          return new Response(unsubscribePage(uid, token), {
            headers: {
              "content-type": "text/html; charset=utf-8",
              "cache-control": "no-store"
            }
          });
        }

        if (request.method === "POST") {
          currentStage = "unsubscribe-form";
          const form = await request.formData();

          const uid = String(form.get("uid") || "");
          const token = String(form.get("token") || "");

          if (!uid || !await verifyUnsubscribeToken(uid, token, env)) {
            return html(
              "Invalid unsubscribe link",
              "This link is invalid or expired.",
              400
            );
          }

          currentStage = "unsubscribe-firestore-update";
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

        return html(
          "Method not allowed",
          "Please use the unsubscribe form.",
          405
        );
      }

      return cors(json({ error: "Not found." }, 404), request);

    } catch (error) {
      const status = Number(error?.status) || 500;
      const safeMessage = String(
        error?.message || "Unknown error"
      ).slice(0, 250);

      // Do not log request headers, bearer tokens, API keys, or secret values.
      console.error("IJMATICS EMAIL WORKER FAILURE", JSON.stringify({
        stage: currentStage,
        name: error?.name || "Error",
        message: safeMessage,
        stack: error?.stack || "No stack available"
      }));

      return cors(json({
        ok: false,
        error: status >= 500
          ? `Email service failed during ${currentStage}. Check Worker logs for the diagnostic.`
          : safeMessage,
        diagnostic: currentStage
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
    headers.set(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type"
    );
    headers.set(
      "Access-Control-Allow-Methods",
      "POST, GET, OPTIONS"
    );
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
    headers: {
      "content-type": "application/json; charset=utf-8"
    }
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

// FIREBASE ADMIN AUTHENTICATION

function b64url(input) {
  const bytes = typeof input === "string"
    ? new TextEncoder().encode(input)
    : input;

  let binary = "";

  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }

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
  if (
    cachedGoogleToken &&
    Date.now() < cachedGoogleTokenExpiry - 60000
  ) {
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
    {
      name: "RSASSA-PKCS1-v1_5",
      hash: "SHA-256"
    },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned)
  );

  const assertion =
    `${unsigned}.${b64url(new Uint8Array(signature))}`;

  const response = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({
      grant_type:
        "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok || !payload.access_token) {
    throw new Error(
      `Google token exchange failed (${response.status}).`
    );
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
    return {
      arrayValue: {
        values: value.map(encodeValue)
      }
    };
  }

  if (typeof value === "object") {
    if (value instanceof Date) {
      return { timestampValue: value.toISOString() };
    }

    return {
      mapValue: {
        fields: encodeFields(value)
      }
    };
  }

  return { stringValue: String(value) };
}

function encodeFields(data) {
  const fields = {};

  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) {
      fields[k] = encodeValue(v);
    }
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

  const responseText = await response.text();
  let data = {};

  try {
    data = responseText ? JSON.parse(responseText) : {};
  } catch {}

  if (!response.ok) {
    const error = new Error(
      data.error?.message ||
      `Firestore request failed (${response.status}).`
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

async function patchDocument(
  path,
  data,
  env,
  updateTime = null,
  deleteFields = []
) {
  const mask = [
    ...new Set([...Object.keys(data), ...deleteFields])
  ];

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
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify({
      fields: encodeFields(data)
    })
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

    if (token) {
      params.set("pageToken", token);
    }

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
    const e = new Error(
      "Sign in as the Ijmatics administrator."
    );

    e.status = 401;

    throw e;
  }

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_API_KEY}`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        idToken: match[1]
      })
    }
  );

  const data = await response.json().catch(() => ({}));
  const user = data.users?.[0];

  const adminEmail = String(
    env.IJMATICS_ADMIN_EMAIL || ADMIN_EMAIL_DEFAULT
  ).trim().toLowerCase();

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
    throw new Error(
      "EMAIL_UNSUBSCRIBE_SECRET secret is missing."
    );
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.EMAIL_UNSUBSCRIBE_SECRET),
    {
      name: "HMAC",
      hash: "SHA-256"
    },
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
    diff |=
      expected.charCodeAt(i) ^
      token.toLowerCase().charCodeAt(i);
  }

  return diff === 0;
}

// SCHEDULER LOCKED
async function runScheduler(env) {
  if (CAMPAIGNS_PAUSED) return;

  // Student campaign scheduler intentionally disabled during testing.
  return;
}

// IMMEDIATE STUDENT PROCESSING LOCKED
async function processCampaign(campaignId, env) {
  if (CAMPAIGNS_PAUSED) return;

  // No student campaigns can be processed during testing.
  return;
}

// Retained utility for the Firestore batch-write fix.
// No student campaign code calls this while campaigns are paused.
async function batchCreateDocuments(items, env) {
  for (let i = 0; i < items.length; i += 400) {
    const chunk = items.slice(i, i + 400);

    const writes = chunk.map(({ path, data }) => ({
      update: {
        name:
          `projects/${PROJECT_ID}/databases/(default)/documents/` +
          path.split("/").map(encodeURIComponent).join("/"),
        fields: encodeFields(data)
      },
      currentDocument: {
        exists: false
      }
    }));

    const raw = await firestoreFetch(
      `${FIRESTORE_ROOT}:batchWrite`,
      env,
      {
        method: "POST",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify({ writes })
      }
    );

    const statuses = raw.status || [];

    for (let j = 0; j < statuses.length; j++) {
      const code = Number(statuses[j].code || 0);

      if (code !== 0 && code !== 6 && code !== 9) {
        throw new Error(
          `Firestore batch write failed with status ${code}.`
        );
      }
    }
  }
}
'''

path = Path("/mnt/data/worker.js")
path.write_text(worker, encoding="utf-8")
print(f"Created {path} ({len(worker):,} characters, {len(worker.splitlines()):,} lines)")

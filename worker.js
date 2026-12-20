/**
 * IJMATICS EMAIL WORKER
 * Cloudflare Worker: admin test email, student campaigns, scheduling, unsubscribe.
 *
 * Required Cloudflare secrets:
 *   FIREBASE_SERVICE_ACCOUNT   Full Google service-account JSON
 *   BREVO_API_KEY              Brevo v3 API key (not SMTP key)
 *   EMAIL_UNSUBSCRIBE_SECRET   Long random secret
 *
 * Required variable:
 *   BREVO_SENDER_EMAIL         Verified Brevo sender email
 *
 * Optional variables:
 *   BREVO_SENDER_NAME          Defaults to "Ijmatics"
 *   IJMATICS_ADMIN_EMAIL       Defaults to "jahangeerahmedu@gmail.com"
 *   FIREBASE_PROJECT_ID        Defaults to "ijmatics"
 *
 * Cron Trigger: * * * * *
 */

const PROJECT_DEFAULT = "ijmatics";
const ADMIN_DEFAULT = "jahangeerahmedu@gmail.com";
const TEST_RECIPIENT = "jahangeerahmed653@gmail.com";
const WORKER_ORIGIN = "https://ijmatics-email-scheduler.jahangeerahmedu.workers.dev";
const BREVO_URL = "https://api.brevo.com/v3/smtp/email";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const FIREBASE_KEYS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const MAX_CAMPAIGNS = 5;
const MAX_RECIPIENTS = 10;
const RETRY_MINUTES = [1, 5, 15];

let serviceToken = "";
let serviceTokenExpiry = 0;
let cachedFirebaseKeys = [];
let firebaseKeysExpiry = 0;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return response(null, 204);
    try {
      if (url.pathname === "/health" && request.method === "GET") {
        return json({ ok: true, service: "ijmatics-email-scheduler" });
      }
      if (url.pathname === "/unsubscribe" && request.method === "GET") {
        return html(await unsubscribePage(url.searchParams.get("uid") || "", url.searchParams.get("token") || "", env));
      }
      if (url.pathname === "/unsubscribe" && request.method === "POST") {
        return await unsubscribePost(request, env);
      }
      if (url.pathname === "/api/campaign" && request.method === "POST") {
        return await campaignApi(request, env, ctx);
      }
      if (url.pathname === "/api/student" && request.method === "POST") return await studentApi(request, env);
      if (url.pathname === "/api/public-test" && request.method === "GET") return await publicTestApiGet(url, env);
      if (url.pathname === "/api/public-test" && request.method === "POST") return await publicTestApiPost(request, env);
      if (url.pathname === "/public-test" && request.method === "GET") return html(publicTestPage(url.searchParams.get("token") || ""));
      return json({ error: "Not found." }, 404);
    } catch (e) {
      console.error("Request failed:", safeError(e));
      return json({ error: e.message || "Internal server error." }, 500);
    }
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runScheduler(env));
  }
};

/* HTTP and validation */

function cors() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function response(body, status = 200, headers = {}) {
  return new Response(body, { status, headers: { ...cors(), ...headers } });
}
function json(data, status = 200) {
  return response(JSON.stringify(data), status, { "Content-Type": "application/json; charset=utf-8" });
}
function html(value, status = 200) {
  return response(value, status, { "Content-Type": "text/html; charset=utf-8" });
}
function safeError(e) {
  return { name: e?.name || "Error", message: String(e?.message || e).slice(0, 500) };
}
function setting(env, key) {
  const value = String(env[key] || "").trim();
  if (!value) throw new Error(`Missing Cloudflare setting: ${key}.`);
  return value;
}
function headerValue(value, name) {
  const s = String(value || "").trim();
  if (!s || /[\u0000-\u001F\u007F]/.test(s)) {
    throw new Error(`${name} is missing or contains invalid characters. Check its Cloudflare setting.`);
  }
  return s;
}
function validEmail(value) {
  const s = String(value || "").trim();
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}
function subjectValue(value) {
  const s = String(value || "").trim();
  if (!s || s.length > 150 || /[\r\n]/.test(s)) throw new Error("Enter a subject of 1–150 characters on one line.");
  return s;
}
function messageValue(value) {
  const s = String(value || "").trim();
  if (!s || s.length > 10000) throw new Error("Enter a message of 1–10,000 characters.");
  return s;
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
}
function b64url(bytes) {
  let binary = "";
  for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function unb64url(value) {
  const s = String(value).replace(/-/g, "+").replace(/_/g, "/");
  const padded = s + "=".repeat((4 - s.length % 4) % 4);
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
}
function enc(value) {
  return new TextEncoder().encode(value);
}
function dec(value) {
  return new TextDecoder().decode(value);
}
function timestampMs(value) {
  if (!value) return 0;
  const n = typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(n) ? n : 0;
}

/* Firebase admin identity: verify the signed-in Firebase ID token */

async function getFirebaseKeys() {
  if (cachedFirebaseKeys.length && Date.now() < firebaseKeysExpiry) return cachedFirebaseKeys;
  const r = await fetch(FIREBASE_KEYS_URL);
  if (!r.ok) throw new Error("Unable to validate Firebase sign-in right now.");
  const d = await r.json();
  cachedFirebaseKeys = d.keys || [];
  firebaseKeysExpiry = Date.now() + 50 * 60 * 1000;
  return cachedFirebaseKeys;
}

async function verifyIdToken(token, env) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new Error("Invalid sign-in token.");
  let h, p;
  try {
    h = JSON.parse(dec(unb64url(parts[0])));
    p = JSON.parse(dec(unb64url(parts[1])));
  } catch {
    throw new Error("Invalid sign-in token.");
  }
  const project = env.FIREBASE_PROJECT_ID || PROJECT_DEFAULT;
  const now = Math.floor(Date.now() / 1000);
  if (h.alg !== "RS256" || !h.kid ||
      p.aud !== project || p.iss !== `https://securetoken.google.com/${project}` ||
      !p.sub || p.sub.length > 128 || !p.exp || p.exp <= now ||
      !p.iat || p.iat > now + 300) {
    throw new Error("Your sign-in token is expired or invalid. Sign in again.");
  }
  const jwk = (await getFirebaseKeys()).find(k => k.kid === h.kid);
  if (!jwk) throw new Error("Could not validate sign-in token. Sign in again.");
  const key = await crypto.subtle.importKey(
    "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
  );
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5", key, unb64url(parts[2]), enc(`${parts[0]}.${parts[1]}`)
  );
  if (!ok) throw new Error("Invalid sign-in token.");
  return p;
}

async function verifyAdmin(request, env) {
  const match = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i);
  if (!match) throw new Error("Sign in with the verified administrator account.");
  const claims = await verifyIdToken(match[1], env);
  const expected = String(env.IJMATICS_ADMIN_EMAIL || ADMIN_DEFAULT).trim().toLowerCase();
  if (!claims.email_verified || String(claims.email || "").toLowerCase() !== expected) {
    throw new Error("Only the verified Ijmatics administrator can use this service.");
  }
  return claims;
}

/* Firebase service account and Firestore REST */

function project(env) {
  return env.FIREBASE_PROJECT_ID || PROJECT_DEFAULT;
}
function docsBase(env) {
  return `https://firestore.googleapis.com/v1/projects/${project(env)}/databases/(default)/documents`;
}
function encodeValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encodeValue) } };
  if (typeof v === "object") {
    const fields = {};
    for (const [k, value] of Object.entries(v)) fields[k] = encodeValue(value);
    return { mapValue: { fields } };
  }
  return { nullValue: null };
}
function encodeFields(data) {
  const fields = {};
  for (const [k, v] of Object.entries(data)) fields[k] = encodeValue(v);
  return fields;
}
function decodeValue(v) {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decodeValue);
  if ("mapValue" in v) return decodeFields(v.mapValue.fields || {});
  return null;
}
function decodeFields(fields = {}) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) out[k] = decodeValue(v);
  return out;
}
async function getServiceToken(env) {
  if (serviceToken && Date.now() < serviceTokenExpiry - 60000) return serviceToken;
  let account;
  try {
    account = JSON.parse(setting(env, "FIREBASE_SERVICE_ACCOUNT"));
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT must contain the complete service-account JSON.");
  }
  if (!account.client_email || !account.private_key) {
    throw new Error("Firebase service-account JSON is missing client_email or private_key.");
  }
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(enc(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(enc(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600
  })));
  const unsigned = `${head}.${claims}`;
  const pem = account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const key = await crypto.subtle.importKey(
    "pkcs8", Uint8Array.from(atob(pem), c => c.charCodeAt(0)),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc(unsigned));
  const assertion = `${unsigned}.${b64url(sig)}`;
  const r = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error(`Firebase service authentication failed (${r.status}).`);
  serviceToken = d.access_token;
  serviceTokenExpiry = Date.now() + Number(d.expires_in || 3600) * 1000;
  return serviceToken;
}

async function firestore(pathOrUrl, env, options = {}) {
  const token = await getServiceToken(env);
  const url = pathOrUrl.startsWith("https://")
    ? pathOrUrl
    : `${docsBase(env)}/${pathOrUrl.replace(/^\/+/, "")}`;
  const r = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {})
    }
  });
  const raw = await r.text();
  let d = {};
  try { d = raw ? JSON.parse(raw) : {}; } catch {}
  if (!r.ok) {
    const e = new Error(d.error?.message || `Firestore request failed (${r.status}).`);
    e.status = r.status;
    e.providerStatus = d.error?.status || "";
    throw e;
  }
  return d;
}
async function getDoc(path, env) {
  try {
    const d = await firestore(path, env);
    return { id: d.name.split("/").pop(), updateTime: d.updateTime, data: decodeFields(d.fields || {}) };
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}
async function putDoc(path, data, env) {
  return firestore(path, env, { method: "PATCH", body: JSON.stringify({ fields: encodeFields(data) }) });
}
async function patchDoc(path, data, env, updateTime = null) {
  const url = new URL(`${docsBase(env)}/${path.replace(/^\/+/, "")}`);
  for (const key of Object.keys(data)) url.searchParams.append("updateMask.fieldPaths", key);
  if (updateTime) url.searchParams.set("currentDocument.updateTime", updateTime);
  return firestore(url.toString(), env, {
    method: "PATCH",
    body: JSON.stringify({ fields: encodeFields(data) })
  });
}
async function listDocs(collection, env, pageSize = 500) {
  const all = [];
  let pageToken = "";
  do {
    const u = new URL(`${docsBase(env)}/${collection}`);
    u.searchParams.set("pageSize", String(pageSize));
    if (pageToken) u.searchParams.set("pageToken", pageToken);
    const d = await firestore(u.toString(), env);
    for (const doc of d.documents || []) {
      all.push({
        id: doc.name.split("/").pop(),
        updateTime: doc.updateTime,
        data: decodeFields(doc.fields || {})
      });
    }
    pageToken = d.nextPageToken || "";
  } while (pageToken && all.length < 10000);
  return all;
}
async function createRecipient(path, data, env) {
  const parts = path.split("/");
  const id = parts.pop();
  const collection = parts.join("/");
  const u = new URL(`${docsBase(env)}/${collection}`);
  u.searchParams.set("documentId", id);
  try {
    await firestore(u.toString(), env, {
      method: "POST",
      body: JSON.stringify({ fields: encodeFields(data) })
    });
    return true;
  } catch (e) {
    if (e.status === 409 || e.providerStatus === "ALREADY_EXISTS") return false;
    throw e;
  }
}

/* Brevo */

async function sendBrevo({ to, subject, textContent, htmlContent }, env) {
  const apiKey = headerValue(setting(env, "BREVO_API_KEY"), "BREVO_API_KEY");
  const sender = headerValue(setting(env, "BREVO_SENDER_EMAIL"), "BREVO_SENDER_EMAIL");
  if (!validEmail(sender)) throw new Error("BREVO_SENDER_EMAIL must be a verified email address.");
  const senderName = String(env.BREVO_SENDER_NAME || "Ijmatics").trim();
  const r = await fetch(BREVO_URL, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json", "api-key": apiKey },
    body: JSON.stringify({
      sender: { name: senderName || "Ijmatics", email: sender },
      to: [{ email: to }],
      subject,
      textContent,
      htmlContent
    })
  });
  const raw = await r.text();
  let d = {};
  try { d = raw ? JSON.parse(raw) : {}; } catch {}
  if (!r.ok) {
    const e = new Error(`Brevo rejected the email (${r.status}): ${d.message || raw || "Unknown provider error"}`.slice(0, 700));
    e.status = r.status;
    throw e;
  }
  return d;
}

/* Campaign API used by admin-management.js */

async function campaignApi(request, env, ctx) {
  try {
    await verifyAdmin(request, env);
  } catch (e) {
    return json({ error: e.message }, 401);
  }

  let body;
  try { body = await request.json(); } catch {
    return json({ error: "Invalid JSON request." }, 400);
  }

  const action = String(body.action || "");

  if (action === "test") {
    let subject, message;
    try {
      subject = subjectValue(body.subject);
      message = messageValue(body.message);
      await sendBrevo({
        to: TEST_RECIPIENT,
        subject: `[Ijmatics test] ${subject}`,
        textContent: `${message}\n\nThis is an administrator test email. It was not sent to students.`,
        htmlContent: `<div style="font-family:Arial,sans-serif;line-height:1.6"><p>${escapeHtml(message).replace(/\n/g, "<br>")}</p><hr><p style="color:#777;font-size:12px">Administrator test email. No students were emailed.</p></div>`
      }, env);
      return json({ ok: true, recipient: TEST_RECIPIENT, message: `Test email accepted by Brevo for ${TEST_RECIPIENT}.` });
    } catch (e) {
      return json({ error: e.message, stage: "brevo-send" }, 502);
    }
  }

  if (action === "history") {
    try {
      const docs = await listDocs("emailCampaigns", env, 500);
      docs.sort((a, b) => timestampMs(b.data.createdAt) - timestampMs(a.data.createdAt));
      return json({
        ok: true,
        campaigns: docs.slice(0, 50).map(({ id, data }) => ({
          id,
          subject: data.subject || "",
          message: data.message || "",
          status: data.status || "preparing",
          createdAt: data.createdAt || null,
          sendAfter: data.sendAfter || null,
          delaySeconds: Number(data.delaySeconds || 0),
          recipientCount: Number(data.recipientCount || 0),
          acceptedCount: Number(data.acceptedCount || data.sentCount || 0),
          sentCount: Number(data.sentCount || data.acceptedCount || 0),
          failedCount: Number(data.failedCount || 0),
          pendingCount: Number(data.pendingCount || 0),
          uncertainCount: Number(data.uncertainCount || 0)
        }))
      });
    } catch (e) {
      return json({ error: e.message }, 500);
    }
  }

  if (action === "create") {
    let subject, message;
    try {
      subject = subjectValue(body.subject);
      message = messageValue(body.message);
    } catch (e) {
      return json({ error: e.message }, 400);
    }
    const delay = Number(body.delaySeconds || 0);
    if (!Number.isInteger(delay) || delay < 0 || delay > 30 * 24 * 3600 || (delay > 0 && delay < 60)) {
      return json({ error: "Scheduled delay must be between 1 minute and 30 days." }, 400);
    }
    const id = crypto.randomUUID();
    const createdAt = new Date();
    const sendAfter = new Date(createdAt.getTime() + delay * 1000);
    const campaign = {
      subject, message,
      status: delay ? "scheduled" : "preparing",
      createdAt, sendAfter, delaySeconds: delay,
      recipientCount: 0, acceptedCount: 0, sentCount: 0,
      failedCount: 0, pendingCount: 0, uncertainCount: 0,
      createdBy: "verified-admin",
      snapshotComplete: false,
      nextAttemptAt: null
    };
    try {
      await putDoc(`emailCampaigns/${id}`, campaign, env);
      if (!delay) ctx.waitUntil(processCampaign(id, env));
      return json({ ok: true, campaignId: id, status: campaign.status, sendAfter: sendAfter.toISOString() });
    } catch (e) {
      return json({ error: `Could not create campaign: ${e.message}` }, 500);
    }
  }

  return json({ error: "Unsupported campaign action." }, 400);
}

/* Student eligibility and campaign recipient snapshot */

function eligibleStudent(doc, env) {
  const u = doc.data || {};
  const email = String(u.email || "").trim();
  const role = String(u.role || "student").toLowerCase();
  const status = String(u.status || "active").toLowerCase();
  const adminEmail = String(env.IJMATICS_ADMIN_EMAIL || ADMIN_DEFAULT).trim().toLowerCase();
  if (!validEmail(email)) return false;
  if (role !== "student" && role !== "") return false;
  if (email.toLowerCase() === adminEmail) return false;
  if (["suspended", "disabled", "inactive", "deleted"].includes(status)) return false;
  if (u.emailMarketingOptOut === true || u.emailUnsubscribed === true) return false;
  return true;
}

async function snapshotRecipients(campaignId, env) {
  const users = await listDocs("users", env, 500);
  let total = 0;
  for (const user of users) {
    if (!eligibleStudent(user, env)) continue;
    const path = `emailCampaigns/${campaignId}/recipients/${user.id}`;
    await createRecipient(path, {
      uid: user.id,
      email: String(user.data.email).trim(),
      displayName: String(user.data.displayName || user.data.publicName || "Student"),
      status: "queued",
      attempts: 0,
      createdAt: new Date(),
      nextAttemptAt: null
    }, env);
    total++;
  }
  const campaign = await getDoc(`emailCampaigns/${campaignId}`, env);
  const recipients = await listDocs(`emailCampaigns/${campaignId}/recipients`, env, 500);
  const queued = recipients.filter(r => r.data.status === "queued" || r.data.status === "retry").length;
  await patchDoc(`emailCampaigns/${campaignId}`, {
    snapshotComplete: true,
    recipientCount: recipients.length,
    pendingCount: queued,
    status: recipients.length ? "sending" : "completed_no_recipients",
    snapshotAt: new Date(),
    updatedAt: new Date()
  }, env, campaign?.updateTime || null);
  return total;
}

/* Delivery engine */

function due(value) {
  return !value || timestampMs(value) <= Date.now();
}

async function processCampaign(id, env) {
  const path = `emailCampaigns/${id}`;
  try {
    let doc = await getDoc(path, env);
    if (!doc) return;
    let c = doc.data;
    if (["sent", "completed_with_errors", "completed_no_recipients", "needs_review"].includes(c.status)) return;
    if (!due(c.sendAfter)) return;
    if (timestampMs(c.leaseUntil) > Date.now()) return;

    const lease = crypto.randomUUID();
    try {
      await patchDoc(path, {
        leaseToken: lease,
        leaseUntil: new Date(Date.now() + 50 * 1000),
        status: c.snapshotComplete ? "sending" : "preparing",
        updatedAt: new Date()
      }, env, doc.updateTime);
    } catch (e) {
      if (e.status === 409 || e.providerStatus === "FAILED_PRECONDITION") return;
      throw e;
    }

    doc = await getDoc(path, env);
    c = doc.data;

    if (!c.snapshotComplete) {
      await snapshotRecipients(id, env);
      doc = await getDoc(path, env);
      c = doc.data;
    }

    await sendRecipientBatch(id, env, lease);
  } catch (e) {
    console.error("Campaign processing failed:", id, safeError(e));
    try {
      const latest = await getDoc(path, env);
      if (latest && !["sent", "completed_with_errors", "completed_no_recipients", "needs_review"].includes(latest.data.status)) {
        await patchDoc(path, {
          status: "needs_review",
          lastError: String(e.message || e).slice(0, 500),
          leaseUntil: null,
          leaseToken: null,
          updatedAt: new Date()
        }, env, latest.updateTime);
      }
    } catch (inner) {
      console.error("Could not record campaign error:", safeError(inner));
    }
  }
}

async function sendRecipientBatch(id, env, lease) {
  const base = `emailCampaigns/${id}`;
  let recipients = await listDocs(`${base}/recipients`, env, 500);

  // A recipient left in "sending" after a prior invocation is ambiguous.
  // Mark it uncertain rather than risk sending a duplicate.
  for (const r of recipients) {
    if (r.data.status === "sending" && Date.now() - timestampMs(r.data.lastAttemptAt) > 2 * 60 * 1000) {
      await patchDoc(`${base}/recipients/${r.id}`, {
        status: "uncertain",
        lastError: "Previous attempt stopped before its delivery outcome could be confirmed.",
        updatedAt: new Date()
      }, env);
    }
  }

  recipients = await listDocs(`${base}/recipients`, env, 500);
  const batch = recipients.filter(r =>
    ["queued", "retry"].includes(r.data.status) && due(r.data.nextAttemptAt)
  ).slice(0, MAX_RECIPIENTS);

  for (const recipient of batch) {
    const currentCampaign = await getDoc(base, env);
    if (!currentCampaign || currentCampaign.data.leaseToken !== lease) return;

    const recipientPath = `${base}/recipients/${recipient.id}`;
    const attempts = Number(recipient.data.attempts || 0) + 1;
    try {
      await patchDoc(recipientPath, {
        status: "sending",
        attempts,
        lastAttemptAt: new Date(),
        updatedAt: new Date()
      }, env, recipient.updateTime);
    } catch (e) {
      if (e.status === 409 || e.providerStatus === "FAILED_PRECONDITION") continue;
      throw e;
    }

    const fresh = await getDoc(recipientPath, env);
    const email = String(fresh?.data.email || "").trim();
    const displayName = String(fresh?.data.displayName || "Student");
    if (!validEmail(email)) {
      await patchDoc(recipientPath, {
        status: "failed", lastError: "Invalid recipient email.", updatedAt: new Date()
      }, env);
      continue;
    }

    const campaign = currentCampaign.data;
    const unsubscribe = await unsubscribeUrl(recipient.id, env);
    const plain = `${campaign.message}\n\nTo stop receiving Ijmatics email announcements, unsubscribe here:\n${unsubscribe}`;
    const rich = `<div style="font-family:Arial,sans-serif;line-height:1.65;color:#222"><p>Hello ${escapeHtml(displayName)},</p><div>${escapeHtml(campaign.message).replace(/\n/g, "<br>")}</div><hr><p style="font-size:12px;color:#666">You are receiving this message because you have an Ijmatics student account. <a href="${escapeHtml(unsubscribe)}">Unsubscribe</a></p></div>`;

    try {
      const result = await sendBrevo({
        to: email, subject: campaign.subject, textContent: plain, htmlContent: rich
      }, env);
      await patchDoc(recipientPath, {
        status: "sent",
        sentAt: new Date(),
        brevoMessageId: String(result.messageId || ""),
        lastError: null,
        updatedAt: new Date()
      }, env);
    } catch (e) {
      const status = Number(e.status || 0);
      if (status === 429 && attempts <= RETRY_MINUTES.length) {
        await patchDoc(recipientPath, {
          status: "retry",
          nextAttemptAt: new Date(Date.now() + RETRY_MINUTES[attempts - 1] * 60000),
          lastError: String(e.message).slice(0, 500),
          updatedAt: new Date()
        }, env);
      } else if (status >= 400 && status < 500 && status !== 408) {
        await patchDoc(recipientPath, {
          status: "failed", lastError: String(e.message).slice(0, 500), updatedAt: new Date()
        }, env);
      } else {
        await patchDoc(recipientPath, {
          status: "uncertain", lastError: String(e.message || e).slice(0, 500), updatedAt: new Date()
        }, env);
      }
    }
  }

  await updateCampaignCounts(id, env, lease);
}

async function updateCampaignCounts(id, env, lease) {
  const path = `emailCampaigns/${id}`;
  const campaign = await getDoc(path, env);
  if (!campaign || campaign.data.leaseToken !== lease) return;
  const recipients = await listDocs(`${path}/recipients`, env, 500);
  const count = s => recipients.filter(r => r.data.status === s).length;
  const sent = count("sent");
  const failed = count("failed");
  const uncertain = count("uncertain");
  const pending = count("queued") + count("retry") + count("sending");
  let status = "sending";
  if (!pending && uncertain) status = "needs_review";
  else if (!pending && failed) status = "completed_with_errors";
  else if (!pending && sent === recipients.length) status = "sent";
  else if (!recipients.length) status = "completed_no_recipients";

  await patchDoc(path, {
    recipientCount: recipients.length,
    acceptedCount: sent,
    sentCount: sent,
    failedCount: failed,
    pendingCount: pending,
    uncertainCount: uncertain,
    status,
    updatedAt: new Date(),
    leaseUntil: null,
    leaseToken: null
  }, env, campaign.updateTime);
}

async function runScheduler(env) {
  try { await enforceDailyStreaks(env); } catch (e) { console.error("Daily streak enforcement failed:", safeError(e)); }
  try {
    const docs = await listDocs("emailCampaigns", env, 500);
    const dueCampaigns = docs
      .filter(d => ["scheduled", "preparing", "sending"].includes(d.data.status) && due(d.data.sendAfter))
      .sort((a, b) => timestampMs(a.data.sendAfter) - timestampMs(b.data.sendAfter))
      .slice(0, MAX_CAMPAIGNS);
    for (const c of dueCampaigns) await processCampaign(c.id, env);
  } catch (e) {
    console.error("Scheduler failed:", safeError(e));
  }
}


/* Ijmatics verified submissions, anonymous test links, and streak enforcement */
function karachiDate(value=new Date()){return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Karachi",year:"numeric",month:"2-digit",day:"2-digit"}).format(value)}
function shiftDate(s,n){const [y,m,d]=s.split("-").map(Number);return new Date(Date.UTC(y,m-1,d+n)).toISOString().slice(0,10)}
function randomToken(n=24){const b=new Uint8Array(n);crypto.getRandomValues(b);return b64url(b)}
function tokenFrom(request){const m=(request.headers.get("Authorization")||"").match(/^Bearer\s+(.+)$/i);return m?m[1]:""}
async function verifyStudent(request,env){if(!tokenFrom(request))throw new Error("Sign in to continue.");return verifyIdToken(tokenFrom(request),env)}
async function ensureStudentAccess(uid,env){
 let doc=await getDoc("users/"+uid,env);if(!doc)return {allowed:true,profile:{role:"student",status:"active"}};
 const u=doc.data||{},now=new Date();
 if(!u.role||!u.status){await patchDoc("users/"+uid,{role:u.role||"student",status:u.status||"active",updatedAt:now},env,doc.updateTime);doc=await getDoc("users/"+uid,env)}
 if(doc.data.role!=="student")return {allowed:true,profile:doc.data};
 if(doc.data.status==="banned"&&timestampMs(doc.data.banUntil)>Date.now())return {allowed:false,profile:doc.data,banUntil:new Date(timestampMs(doc.data.banUntil)).toISOString()};
 if(u.status==="banned"){await patchDoc("users/"+uid,{status:"active",banUntil:null,banReason:null,streakCount:0,updatedAt:now},env,doc.updateTime);doc=await getDoc("users/"+uid,env)}
 const last=String(doc.data.lastCompletedDate||""),streak=Number(doc.data.streakCount||0),yesterday=shiftDate(karachiDate(now),-1);
 if(last&&streak>0&&last<yesterday){const until=new Date(now.getTime()+7*86400000);await patchDoc("users/"+uid,{status:"banned",banUntil:until,banReason:"missed_daily_streak",bannedAt:now,updatedAt:now},env,doc.updateTime);return {allowed:false,profile:{...doc.data,status:"banned"},banUntil:until.toISOString()}}
 return {allowed:true,profile:doc.data};
}
async function recordVerifiedAttempt(uid,testId,selected,autoSubmitted,env){
 if(!/^[A-Za-z0-9_-]{1,150}$/.test(testId))throw new Error("Invalid test identifier.");
 const [test,key]=await Promise.all([getDoc("tests/"+testId,env),getDoc("testKeys/"+testId,env)]);
 if(!test||test.data.published!==true||test.data.secured!==true)throw new Error("Published test unavailable.");
 if(!key||!Array.isArray(key.data.answers))throw new Error("Answer key unavailable.");
 const qs=test.data.questions||[],answers=key.data.answers;
 if(!qs.length||qs.length!==answers.length||selected.length!==qs.length||qs.length>500)throw new Error("Submitted answers do not match the test.");
 let score=0;
 for(let i=0;i<qs.length;i++){const v=selected[i];if(!Number.isInteger(v)||v< -1||v>=(qs[i].options||[]).length)throw new Error("Invalid answer choice.");if(v>=0&&v===Number(answers[i]))score++}
 const access=await ensureStudentAccess(uid,env);if(!access.allowed){const e=new Error("Your account is temporarily restricted for missing the daily study streak.");e.status=403;e.banUntil=access.banUntil;throw e}
 const now=new Date(),today=karachiDate(now),profileDoc=await getDoc("users/"+uid,env),p=profileDoc?.data||{},last=String(p.lastCompletedDate||"");
 let streak=1;if(last===today)streak=Math.max(1,Number(p.streakCount||0));else if(last===shiftDate(today,-1))streak=Number(p.streakCount||0)+1;
 const attemptId=crypto.randomUUID(),record={attemptId,testId,testTitle:String(test.data.title||"Test"),subject:String(test.data.subject||""),chapter:String(test.data.chapter||""),total:qs.length,selected,score,pct:Math.round(score/qs.length*1000)/10,autoSubmitted:!!autoSubmitted,createdAt:now,verifiedByServer:true};
 await putDoc("users/"+uid+"/attempts/"+attemptId,record,env);
 await putDoc("users/"+uid+"/results/"+testId,record,env);
 await patchDoc("users/"+uid,{role:p.role||"student",status:"active",lastCompletedDate:today,streakCount:streak,streakUpdatedAt:now,updatedAt:now},env,profileDoc?.updateTime||null);
 return {attemptId,score,total:qs.length,pct:record.pct,streak,createdAt:now.toISOString()};
}
function practiceDifficulty(q){
 const v=String(q.difficulty||q.level||"medium").toLowerCase();
 if(v.includes("easy")||v==="1")return "easy";
 if(v.includes("hard")||v==="3")return "hard";
 return "medium";
}
function practiceShuffle(items){
 const a=items.slice();for(let i=a.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[a[i],a[j]]=[a[j],a[i]]}return a;
}
async function createPracticeSession(uid,body,env){
 const access=await ensureStudentAccess(uid,env);if(!access.allowed){const e=new Error("Your account is temporarily restricted for missing the daily study streak.");e.status=403;e.banUntil=access.banUntil;throw e}
 const count=Number(body.count),duration=Math.max(10,Math.min(240,Number(body.duration)||60));
 const quotas=Array.isArray(body.quotas)?body.quotas:[],difficulty=body.difficulty||{};
 const diff=["easy","medium","hard"].map(k=>Number(difficulty[k]||0));
 if(!Number.isInteger(count)||count<1||count>200||!quotas.length||quotas.reduce((n,x)=>n+Number(x.count||0),0)!==count||diff.reduce((a,b)=>a+b,0)!==100)throw new Error("Practice test settings are invalid.");
 const allowed=["Biology","Chemistry","Physics","English","Logical Reasoning"];
 if(quotas.some(q=>!allowed.includes(String(q.name))||!Number.isInteger(Number(q.count))||Number(q.count)<0))throw new Error("A subject quota is invalid.");
 const tests=await listDocs("tests",env,500),pool=[],keyCache=new Map();
 for(const t of tests){
  if(t.data.published!==true||t.data.secured!==true)continue;
  const key=await getDoc("testKeys/"+t.id,env);if(!key||!Array.isArray(key.data.answers)||key.data.answers.length!==(t.data.questions||[]).length)continue;
  keyCache.set(t.id,{test:t.data,key:key.data});
  (t.data.questions||[]).forEach((q,index)=>{
   const answer=Number(key.data.answers[index]);
   if(!q||!q.question||!Array.isArray(q.options)||q.options.length!==4||!Number.isInteger(answer)||answer<0||answer>3)return;
   pool.push({testId:t.id,index,subject:String(t.data.subject||"Other"),chapter:String(t.data.chapter||"General"),question:String(q.question),options:q.options.map(String),answer,explanation:String((key.data.explanations||[])[index]||""),difficulty:practiceDifficulty(q)});
  });
 }
 const [attempts,legacy]=await Promise.all([listDocs("users/"+uid+"/attempts",env,500),listDocs("users/"+uid+"/results",env,500)]);
 const seenTests=new Set(attempts.map(x=>String(x.data.testId||"")));
 const historyDocs=[...attempts,...legacy.filter(x=>!seenTests.has(String(x.data.testId||x.id)))],history={};
 for(const h of historyDocs){
  const d=h.data||{};
  if(d.generated&&Array.isArray(d.generatedSources)&&Array.isArray(d.generatedAnswers)&&Array.isArray(d.selected)){
   d.generatedSources.forEach((src,i)=>{if(!src||!src.testId||!Number.isInteger(Number(src.index)))return;const k=src.testId+":"+Number(src.index);(history[k]||(history[k]=[])).push({selected:Number(d.selected[i]),answer:Number(d.generatedAnswers[i])})});
  }else if(d.testId&&Array.isArray(d.selected)){
   const cached=keyCache.get(d.testId);
   if(cached&&Array.isArray(cached.key.answers))d.selected.forEach((selected,index)=>{if(selected<0)return;const k=d.testId+":"+index;(history[k]||(history[k]=[])).push({selected:Number(selected),answer:Number(cached.key.answers[index])})});
  }
 }
 const topic={};
 for(const q of pool){const records=history[q.testId+":"+q.index]||[];q.wasCorrect=records.some(x=>x.selected>=0&&x.selected===x.answer);q.wasMissed=records.some(x=>x.selected>=0&&x.selected!==x.answer);const k=q.subject+"::"+q.chapter;if(!topic[k])topic[k]={attempted:0,correct:0};records.forEach(x=>{if(x.selected>=0){topic[k].attempted++;if(x.selected===x.answer)topic[k].correct++}})}
 pool.forEach(q=>{const s=topic[q.subject+"::"+q.chapter];q.topicAccuracy=s&&s.attempted?s.correct/s.attempted:null});
 const chosen=[];
 for(const quota of quotas){
  let candidates=pool.filter(q=>q.subject.toLowerCase()===String(quota.name).toLowerCase());
  if(body.scope==="science")candidates=candidates.filter(q=>["biology","chemistry","physics"].includes(q.subject.toLowerCase()));
  if(body.scope==="biology"||body.scope==="chemistry"||body.scope==="physics")candidates=candidates.filter(q=>q.subject.toLowerCase()===body.scope);
  if(body.skipPreviouslyCorrect)candidates=candidates.filter(q=>!q.wasCorrect);
  candidates=practiceShuffle(candidates).map(q=>({...q,_weight:1+(body.prioritiseMissed&&q.wasMissed?5:0)+(body.prioritiseWeak&&q.topicAccuracy!==null?3*(1-q.topicAccuracy):0)})).sort((a,b)=>b._weight-a._weight);
  const by={easy:[],medium:[],hard:[]};candidates.forEach(q=>by[q.difficulty].push(q));
  const desired=diff.map(v=>Math.floor(Number(quota.count)*v/100));let rem=Number(quota.count)-desired.reduce((a,b)=>a+b,0);for(let i=0;i<rem;i++)desired[i%3]++;
  let picked=[];["easy","medium","hard"].forEach((k,i)=>picked.push(...by[k].slice(0,desired[i])));
  if(picked.length<Number(quota.count)){const used=new Set(picked.map(q=>q.testId+":"+q.index));picked.push(...candidates.filter(q=>!used.has(q.testId+":"+q.index)).slice(0,Number(quota.count)-picked.length))}
  if(picked.length<Number(quota.count))throw new Error(quota.name+" has only "+picked.length+" eligible MCQs; "+quota.count+" requested. Publish more secured MCQs or lower this quota.");
  chosen.push(...picked);
 }
 const selected=practiceShuffle(chosen),sessionId=crypto.randomUUID(),answers=selected.map(q=>q.answer),explanations=selected.map(q=>q.explanation),sources=selected.map(q=>({testId:q.testId,index:q.index,subject:q.subject,chapter:q.chapter}));
 const questions=selected.map(q=>({question:q.question,options:q.options,subject:q.subject,chapter:q.chapter,difficulty:q.difficulty}));
 const now=new Date(),expiresAt=new Date(now.getTime()+(duration+60)*60*1000);
 await putDoc("practiceSessions/"+sessionId,{uid,answers,explanations,sources,questions,createdAt:now,expiresAt,used:false},env);
 return {sessionId,duration,questions,sources,title:"Ijmatics Adaptive Practice Test",subject:"Mixed Subjects",chapter:"Generated practice"};
}
async function submitPracticeSession(uid,sessionId,selected,autoSubmitted,env){
 if(!/^[A-Za-z0-9-]{20,100}$/.test(sessionId)||!Array.isArray(selected))throw new Error("Practice submission is invalid.");
 const path="practiceSessions/"+sessionId,session=await getDoc(path,env);
 if(!session||session.data.uid!==uid||session.data.used===true||timestampMs(session.data.expiresAt)<=Date.now())throw new Error("This practice session has expired or was already submitted.");
 const answers=session.data.answers||[],sources=session.data.sources||[],questions=session.data.questions||[];
 if(!answers.length||selected.length!==answers.length||sources.length!==answers.length)throw new Error("Submitted answers do not match this practice session.");
 let score=0;for(let i=0;i<answers.length;i++){const v=selected[i];if(!Number.isInteger(v)||v< -1||v>3)throw new Error("Invalid answer choice.");if(v>=0&&v===Number(answers[i]))score++}
 const access=await ensureStudentAccess(uid,env);if(!access.allowed){const e=new Error("Your account is temporarily restricted for missing the daily study streak.");e.status=403;e.banUntil=access.banUntil;throw e}
 const now=new Date(),today=karachiDate(now),profileDoc=await getDoc("users/"+uid,env),p=profileDoc?.data||{},last=String(p.lastCompletedDate||"");
 let streak=1;if(last===today)streak=Math.max(1,Number(p.streakCount||0));else if(last===shiftDate(today,-1))streak=Number(p.streakCount||0)+1;
 const attemptId=crypto.randomUUID(),record={attemptId,testId:"generated-"+sessionId,testTitle:"Ijmatics Adaptive Practice Test",subject:"Mixed Subjects",chapter:"Generated practice",total:answers.length,selected,score,pct:Math.round(score/answers.length*1000)/10,generated:true,generatedAnswers:answers,generatedSources:sources,autoSubmitted:!!autoSubmitted,createdAt:now,verifiedByServer:true};
 await putDoc("users/"+uid+"/attempts/"+attemptId,record,env);
 await patchDoc("users/"+uid,{role:p.role||"student",status:"active",lastCompletedDate:today,streakCount:streak,streakUpdatedAt:now,updatedAt:now},env,profileDoc?.updateTime||null);
 await patchDoc(path,{used:true,submittedAt:now,attemptId},env,session.updateTime);
 return {attemptId,score,total:answers.length,pct:record.pct,streak,answers,explanations:session.data.explanations||[],createdAt:now.toISOString()};
}

async function recordChallengeAttempt(uid,challengeId,selected,env){
 if(!/^[A-Za-z0-9_-]{1,150}$/.test(challengeId))throw new Error("Invalid challenge identifier.");
 const [challenge,key]=await Promise.all([getDoc("challenges/"+challengeId,env),getDoc("challengeKeys/"+challengeId,env)]);
 if(!challenge||challenge.data.published!==true||!key||!Array.isArray(key.data.answers))throw new Error("Published challenge or answer key unavailable.");
 const qs=challenge.data.questions||[],answers=key.data.answers;
 if(!qs.length||qs.length>10||qs.length!==answers.length||selected.length!==qs.length)throw new Error("Submitted answers do not match this challenge.");
 let score=0;for(let i=0;i<qs.length;i++){const v=selected[i];if(!Number.isInteger(v)||v< -1||v>=(qs[i].options||[]).length)throw new Error("Invalid answer choice.");if(v>=0&&v===Number(answers[i]))score++}
 const access=await ensureStudentAccess(uid,env);if(!access.allowed){const e=new Error("Your account is temporarily restricted for missing the daily study streak.");e.status=403;e.banUntil=access.banUntil;throw e}
 const now=new Date(),today=karachiDate(now),profileDoc=await getDoc("users/"+uid,env),p=profileDoc?.data||{},last=String(p.lastCompletedDate||"");
 let streak=1;if(last===today)streak=Math.max(1,Number(p.streakCount||0));else if(last===shiftDate(today,-1))streak=Number(p.streakCount||0)+1;
 const record={challengeId,selected,total:qs.length,score,date:String(challenge.data.date||today),createdAt:now,verifiedByServer:true};
 await putDoc("users/"+uid+"/challengeResults/"+challengeId,record,env);
 await patchDoc("users/"+uid,{role:p.role||"student",status:"active",lastCompletedDate:today,streakCount:streak,streakUpdatedAt:now,updatedAt:now},env,profileDoc?.updateTime||null);
 return {score,total:qs.length,streak};
}
async function studentApi(request,env){
 let claims,body;try{claims=await verifyStudent(request,env)}catch(e){return json({error:e.message},401)}
 try{body=await request.json()}catch{return json({error:"Invalid JSON."},400)}
 try{
  if(body.action==="status"){const s=await ensureStudentAccess(claims.sub,env);return json({ok:true,allowed:s.allowed,status:s.profile.status||"active",banUntil:s.banUntil||null})}
  if(body.action==="submitTest"){if(!Array.isArray(body.selected))return json({error:"Submitted answers are missing."},400);return json({ok:true,result:await recordVerifiedAttempt(claims.sub,String(body.testId||""),body.selected,!!body.autoSubmitted,env)})}
  if(body.action==="submitChallenge"){if(!Array.isArray(body.selected))return json({error:"Submitted answers are missing."},400);return json({ok:true,result:await recordChallengeAttempt(claims.sub,String(body.challengeId||""),body.selected,env)})}
  if(body.action==="createPractice"){return json({ok:true,practice:await createPracticeSession(claims.sub,body,env)})}
  if(body.action==="submitGenerated"){return json({ok:true,result:await submitPracticeSession(claims.sub,String(body.sessionId||""),body.selected,!!body.autoSubmitted,env)})}
  if(body.action==="createShare"){
   const email=String(claims.email||"").toLowerCase();if(!claims.email_verified||email!==String(env.IJMATICS_ADMIN_EMAIL||ADMIN_DEFAULT).toLowerCase())return json({error:"Administrator access required."},403);
   const test=await getDoc("tests/"+String(body.testId||""),env);if(!test||test.data.published!==true||test.data.secured!==true)return json({error:"Only a published secured test can be shared."},400);
   const shareToken=randomToken(),expiresAt=new Date(Date.now()+30*86400000);
   await putDoc("publicTestShares/"+shareToken,{testId:String(body.testId),active:true,createdAt:new Date(),expiresAt,createdBy:claims.sub,attemptCount:0},env);
   return json({ok:true,token:shareToken,shareUrl:WORKER_ORIGIN+"/public-test?token="+shareToken,expiresAt:null});
  }
  return json({error:"Unsupported action."},400);
 }catch(e){return json({error:e.message||"Request failed.",banUntil:e.banUntil||null},e.status||400)}
}
async function publicTestApiGet(url,env){
 const token=String(url.searchParams.get("token")||"");if(!/^[A-Za-z0-9_-]{20,100}$/.test(token))return json({error:"Invalid share link."},400);
 const share=await getDoc("publicTestShares/"+token,env);if(!share||share.data.active!==true||(share.data.expiresAt && timestampMs(share.data.expiresAt)<=Date.now()))return json({error:"This test link expired or was disabled."},404);
 const test=await getDoc("tests/"+share.data.testId,env);if(!test||test.data.published!==true||test.data.secured!==true)return json({error:"Test unavailable."},404);
 return json({ok:true,title:test.data.title||"Ijmatics Test",subject:test.data.subject||"",chapter:test.data.chapter||"",questions:(test.data.questions||[]).map(q=>({question:String(q.question||""),options:(q.options||[]).map(String)}))});
}
async function publicTestApiPost(request,env){
 let b;try{b=await request.json()}catch{return json({error:"Invalid JSON."},400)}
 const token=String(b.token||""),selected=b.selected;if(!/^[A-Za-z0-9_-]{20,100}$/.test(token)||!Array.isArray(selected))return json({error:"Invalid submission."},400);
 try{
  const share=await getDoc("publicTestShares/"+token,env);if(!share||share.data.active!==true||(share.data.expiresAt&&timestampMs(share.data.expiresAt)<=Date.now()))return json({error:"This test link expired or was disabled."},404);
  const test=await getDoc("tests/"+share.data.testId,env),key=await getDoc("testKeys/"+share.data.testId,env);if(!test||!key)return json({error:"Test unavailable."},404);
  const qs=test.data.questions||[],answers=key.data.answers||[];if(!qs.length||qs.length!==answers.length||selected.length!==qs.length||qs.length>200)return json({error:"Answer count does not match."},400);
  let score=0;for(let i=0;i<qs.length;i++){const v=selected[i];if(!Number.isInteger(v)||v< -1||v>=(qs[i].options||[]).length)return json({error:"Invalid answer choice."},400);if(v>=0&&v===Number(answers[i]))score++}
  const now=new Date(),pct=Math.round(score/qs.length*1000)/10;
  await putDoc("publicTestAttempts/"+crypto.randomUUID(),{shareToken:token,testId:share.data.testId,testTitle:String(test.data.title||"Test"),total:qs.length,selected,score,pct,createdAt:now,anonymous:true},env);
  await patchDoc("publicTestShares/"+token,{attemptCount:Number(share.data.attemptCount||0)+1,lastAttemptAt:now},env,share.updateTime);
  return json({ok:true,score,total:qs.length,pct});
 }catch(e){return json({error:e.message||"Could not submit."},500)}
}
function publicTestPage(token){
 const safe=escapeHtml(String(token||""));if(!/^[A-Za-z0-9_-]{20,100}$/.test(token))return "<!doctype html><html><body><h2>Invalid Ijmatics test link</h2></body></html>";
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ijmatics Public Test</title><style>body{font-family:Arial;background:#f3f6f7;color:#172b32;padding:18px}.wrap{max-width:760px;margin:auto}.card{background:white;border-radius:12px;padding:18px;margin:12px 0}label{display:block;padding:8px 0}button{background:#087f83;color:white;border:0;border-radius:8px;padding:11px 18px}</style></head><body><main class="wrap"><h2>Ijmatics · Public Test</h2><div id="app" class="card">Loading…</div></main><script>const token="'+safe+'",app=document.getElementById("app");let answers=[];function esc(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").split(String.fromCharCode(34)).join("&quot;")}async function load(){try{const r=await fetch("/api/public-test?token="+encodeURIComponent(token)),d=await r.json();if(!r.ok)throw Error(d.error);answers=Array(d.questions.length).fill(-1);app.innerHTML="<h3>"+esc(d.title)+"</h3><p>"+esc(d.subject)+" · "+esc(d.chapter)+" · "+d.questions.length+" MCQs</p>"+d.questions.map((q,i)=>"<section class=card><b>"+(i+1)+". "+esc(q.question)+"</b>"+q.options.map((o,j)=>"<label><input type=radio name=q"+i+" value="+j+"> "+String.fromCharCode(65+j)+". "+esc(o)+"</label>").join("")+"</section>").join("")+"<button id=submit>Submit test</button>";app.querySelectorAll("input").forEach(x=>x.onchange=()=>answers[Number(x.name.slice(1))]=Number(x.value));document.getElementById("submit").onclick=submit}catch(e){app.textContent=e.message}}async function submit(){const b=document.getElementById("submit");b.disabled=true;try{const r=await fetch("/api/public-test",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token,selected:answers})}),d=await r.json();if(!r.ok)throw Error(d.error);app.innerHTML="<h2>Submitted</h2><h3>Score: "+d.score+"/"+d.total+" ("+d.pct+"%)</h3><p>Recorded anonymously.</p>"}catch(e){b.disabled=false;alert(e.message)}}load();</script></body></html>';
}
/* Run streak enforcement once per Karachi calendar date; never ban an account with no completed-test history. */
async function enforceDailyStreaks(env){
 const today=karachiDate(),now=new Date();
 let control=await getDoc("system/streakEnforcement",env);
 if(control?.data?.checkedDate===today)return;
 if(control?.data?.processingDate===today&&Date.now()-timestampMs(control.data.processingAt)<120000)return;
 const lock={processingDate:today,processingAt:now};
 if(control){await patchDoc("system/streakEnforcement",lock,env,control.updateTime);control=await getDoc("system/streakEnforcement",env)}
 else{await putDoc("system/streakEnforcement",lock,env);control=await getDoc("system/streakEnforcement",env)}
 const yesterday=shiftDate(today,-1),users=await listDocs("users",env,500);
 for(const user of users){
  const u=user.data||{},last=String(u.lastCompletedDate||"");
  if((u.role||"student")!=="student"||!last||Number(u.streakCount||0)<1||last>=yesterday||["banned","suspended","disabled","inactive"].includes(u.status))continue;
  const until=new Date(Date.now()+7*86400000);
  await patchDoc("users/"+user.id,{status:"banned",banUntil:until,banReason:"missed_daily_streak",bannedAt:new Date(),updatedAt:new Date()},env,user.updateTime);
 }
 for(const user of users){
  if(user.data.status==="banned"&&timestampMs(user.data.banUntil)<=Date.now()){
   await patchDoc("users/"+user.id,{status:"active",banUntil:null,banReason:null,streakCount:0,updatedAt:new Date()},env,user.updateTime);
  }
 }
 const latest=await getDoc("system/streakEnforcement",env);
 if(latest)await patchDoc("system/streakEnforcement",{checkedDate:today,checkedAt:new Date(),processingDate:null,processingAt:null},env,latest.updateTime);
}
/* Unsubscribe */

async function hmac(uid, env) {
  const secret = setting(env, "EMAIL_UNSUBSCRIBE_SECRET");
  const key = await crypto.subtle.importKey(
    "raw", enc(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return b64url(await crypto.subtle.sign("HMAC", key, enc(uid)));
}
async function validUnsubscribe(uid, token, env) {
  if (!uid || !token) return false;
  const expected = await hmac(uid, env);
  if (expected.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}
async function unsubscribeUrl(uid, env) {
  const token = await hmac(uid, env);
  const u = new URL("/unsubscribe", WORKER_ORIGIN);
  u.searchParams.set("uid", uid);
  u.searchParams.set("token", token);
  return u.toString();
}
async function unsubscribePage(uid, token, env) {
  const ok = await validUnsubscribe(uid, token, env).catch(() => false);
  if (!ok) {
    return "<!doctype html><html><meta charset='utf-8'><title>Ijmatics unsubscribe</title><body style='font-family:Arial;padding:32px'><h2>Invalid unsubscribe link</h2><p>Please use the link from your Ijmatics email.</p></body></html>";
  }
  return `<!doctype html><html><meta charset="utf-8"><title>Unsubscribe from Ijmatics</title><body style="font-family:Arial,sans-serif;max-width:560px;margin:50px auto;padding:20px;line-height:1.6"><h2>Ijmatics email preferences</h2><p>Confirm that you want to stop receiving Ijmatics email announcements.</p><form method="post" action="/unsubscribe"><input type="hidden" name="uid" value="${escapeHtml(uid)}"><input type="hidden" name="token" value="${escapeHtml(token)}"><button style="padding:12px 18px;background:#007b83;color:white;border:0;border-radius:6px">Unsubscribe</button></form></body></html>`;
}
async function unsubscribePost(request, env) {
  let uid = "", token = "";
  const type = request.headers.get("content-type") || "";
  if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
    const form = await request.formData();
    uid = String(form.get("uid") || "");
    token = String(form.get("token") || "");
  } else {
    const body = await request.json().catch(() => ({}));
    uid = String(body.uid || "");
    token = String(body.token || "");
  }
  if (!await validUnsubscribe(uid, token, env).catch(() => false)) {
    return html("<!doctype html><html><body style='font-family:Arial;padding:30px'><h2>Invalid unsubscribe link</h2></body></html>", 400);
  }
  try {
    await patchDoc(`users/${uid}`, {
      emailMarketingOptOut: true,
      emailUnsubscribed: true,
      emailUnsubscribedAt: new Date()
    }, env);
    return html("<!doctype html><html><meta charset='utf-8'><body style='font-family:Arial,sans-serif;max-width:560px;margin:50px auto;padding:20px;line-height:1.6'><h2>You have been unsubscribed</h2><p>You will no longer receive Ijmatics email announcements.</p></body></html>");
  } catch (e) {
    return html(`<p>We could not update your preferences: ${escapeHtml(e.message)}</p>`, 500);
  }
}

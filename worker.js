worker_code = r'''/**
 * IJMATICS EMAIL WORKER
 * Cloudflare Worker — student campaigns, scheduled delivery, admin test, unsubscribe.
 *
 * Required Worker secrets:
 *   FIREBASE_SERVICE_ACCOUNT   (full Google service-account JSON)
 *   BREVO_API_KEY              (Brevo v3 API key; not SMTP key)
 *   EMAIL_UNSUBSCRIBE_SECRET   (long random secret)
 *
 * Required Worker variable:
 *   BREVO_SENDER_EMAIL         (verified sender address)
 *
 * Optional variables:
 *   BREVO_SENDER_NAME          (defaults to "Ijmatics")
 *   IJMATICS_ADMIN_EMAIL       (defaults to "jahangeerahmedu@gmail.com")
 *   FIREBASE_PROJECT_ID        (defaults to "ijmatics")
 *
 * Configure a Cron Trigger of "* * * * *" in Cloudflare for scheduled campaigns.
 */

const PROJECT_ID_DEFAULT = "ijmatics";
const ADMIN_EMAIL_DEFAULT = "jahangeerahmedu@gmail.com";
const TEST_RECIPIENT = "jahangeerahmed653@gmail.com";
const MAX_RECIPIENTS_PER_TICK = 20;
const MAX_CAMPAIGNS_PER_TICK = 5;
const RETRY_MINUTES = [1, 5, 15];
const CAMPAIGN_COLLECTION = "emailCampaigns";
const USERS_COLLECTION = "users";
const BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email";
const FIREBASE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const FIREBASE_AUTH_CERTS = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const WORKER_ORIGIN = "https://ijmatics-email-scheduler.jahangeerahmedu.workers.dev";

let cachedServiceToken = null;
let cachedServiceTokenExpiry = 0;
let cachedFirebaseKeys = null;
let cachedFirebaseKeysExpiry = 0;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return corsResponse(null, 204);
    try {
      if (url.pathname === "/unsubscribe" && request.method === "GET") {
        return htmlResponse(await unsubscribePage(url.searchParams.get("uid") || "", url.searchParams.get("token") || "", env));
      }
      if (url.pathname === "/unsubscribe" && request.method === "POST") {
        return await unsubscribePost(request, env);
      }
      if (url.pathname === "/health" && request.method === "GET") {
        return jsonResponse({ ok: true, service: "ijmatics-email-scheduler" });
      }
      if (url.pathname === "/api/campaign" && request.method === "POST") {
        return await campaignApi(request, env, ctx);
      }
      return jsonResponse({ error: "Not found." }, 404);
    } catch (error) {
      console.error("Worker request failed:", safeError(error));
      return jsonResponse({ error: error.message || "Internal server error." }, 500);
    }
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runScheduler(env));
  }
};

/* ----------------------------- HTTP helpers ----------------------------- */

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "https://ijmatics.geminilaunch.org",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function corsResponse(body, status = 200, headers = {}) {
  return new Response(body, { status, headers: { ...corsHeaders(), ...headers } });
}

function jsonResponse(data, status = 200) {
  return corsResponse(JSON.stringify(data), status, { "Content-Type": "application/json; charset=utf-8" });
}

function htmlResponse(html, status = 200) {
  return corsResponse(html, status, { "Content-Type": "text/html; charset=utf-8" });
}

function safeError(error) {
  return { name: error?.name || "Error", message: String(error?.message || error).slice(0, 500) };
}

function requiredEnv(env, key) {
  const value = String(env[key] || "").trim();
  if (!value) throw new Error(`Missing Cloudflare setting: ${key}.`);
  return value;
}

function cleanHeaderValue(value, label) {
  const v = String(value || "").trim();
  if (!v || /[\u0000-\u001F\u007F]/.test(v)) throw new Error(`${label} is missing or contains invalid characters. Check its Cloudflare setting.`);
  return v;
}

function isValidEmail(value) {
  const s = String(value || "").trim();
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

function b64url(bytes) {
  let binary = "";
  for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromB64url(value) {
  const s = String(value).replace(/-/g, "+").replace(/_/g, "/");
  const padded = s + "=".repeat((4 - s.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

function utf8(value) {
  return new TextEncoder().encode(value);
}

function decodeUtf8(value) {
  return new TextDecoder().decode(value);
}

function htmlEscape(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
}

/* --------------------------- Firebase identity -------------------------- */

async function verifyAdmin(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new Error("Sign in with the verified administrator account.");
  const claims = await verifyFirebaseIdToken(match[1], env);
  const email = String(claims.email || "").toLowerCase();
  const adminEmail = String(env.IJMATICS_ADMIN_EMAIL || ADMIN_EMAIL_DEFAULT).trim().toLowerCase();
  if (!claims.email_verified || !email || email !== adminEmail) {
    throw new Error("Only the verified Ijmatics administrator can use this service.");
  }
  return claims;
}

async function verifyFirebaseIdToken(token, env) {
  const parts = String(token).split(".");
  if (parts.length !== 3) throw new Error("Invalid sign-in token.");
  let header, payload;
  try {
    header = JSON.parse(decodeUtf8(fromB64url(parts[0])));
    payload = JSON.parse(decodeUtf8(fromB64url(parts[1])));
  } catch {
    throw new Error("Invalid sign-in token.");
  }
  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported sign-in token.");
  const projectId = env.FIREBASE_PROJECT_ID || PROJECT_ID_DEFAULT;
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}` ||
      !payload.sub || payload.sub.length > 128 || !payload.exp || payload.exp <= now ||
      !payload.iat || payload.iat > now + 300) {
    throw new Error("Your sign-in token is expired or invalid. Sign in again.");
  }
  const keys = await getFirebasePublicKeys();
  const jwk = keys.find(k => k.kid === header.kid);
  if (!jwk) throw new Error("Could not validate sign-in token. Please sign in again.");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const signingInput = utf8(`${parts[0]}.${parts[1]}`);
  const signature = fromB64url(parts[2]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, signingInput);
  if (!valid) throw new Error("Invalid sign-in token.");
  return payload;
}

async function getFirebasePublicKeys() {
  if (cachedFirebaseKeys && Date.now() < cachedFirebaseKeysExpiry) return cachedFirebaseKeys;
  const response = await fetch(FIREBASE_AUTH_CERTS);
  if (!response.ok) throw new Error("Unable to validate Firebase sign-in right now.");
  const data = await response.json();
  cachedFirebaseKeys = data.keys || [];
  cachedFirebaseKeysExpiry = Date.now() + 50 * 60 * 1000;
  return cachedFirebaseKeys;
}

/* ---------------------------- Service account --------------------------- */

function parseServiceAccount(env) {
  let account;
  try {
    account = JSON.parse(requiredEnv(env, "FIREBASE_SERVICE_ACCOUNT"));
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT must contain the complete service-account JSON.");
  }
  if (!account.client_email || !account.private_key) throw new Error("Firebase service-account JSON is missing client_email or private_key.");
  return account;
}

async function getServiceAccessToken(env) {
  if (cachedServiceToken && Date.now() < cachedServiceTokenExpiry - 60000) return cachedServiceToken;
  const account = parseServiceAccount(env);
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(utf8(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(utf8(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: FIREBASE_TOKEN_ENDPOINT,
    iat: now,
    exp: now + 3600
  })));
  const unsigned = `${header}.${claims}`;
  const pem = account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const key = await crypto.subtle.importKey(
    "pkcs8",
    Uint8Array.from(atob(pem), c => c.charCodeAt(0)),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, utf8(unsigned));
  const assertion = `${unsigned}.${b64url(signature)}`;
  const response = await fetch(FIREBASE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error(`Firebase service authentication failed (${response.status}).`);
  cachedServiceToken = data.access_token;
  cachedServiceTokenExpiry = Date.now() + Number(data.expires_in || 3600) * 1000;
  return cachedServiceToken;
}

/* ------------------------------- Firestore ------------------------------ */

function projectId(env) {
  return env.FIREBASE_PROJECT_ID || PROJECT_ID_DEFAULT;
}

function documentsBase(env) {
  return `https://firestore.googleapis.com/v1/projects/${projectId(env)}/databases/(default)/documents`;
}

function resourceName(path, env) {
  const clean = String(path).replace(/^\/+|\/+$/g, "");
  if (clean.startsWith("projects/")) return clean;
  return `projects/${projectId(env)}/databases/(default)/documents/${clean}`;
}

function firestoreValue(value) {
  if (value === null) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(firestoreValue) } };
  if (typeof value === "object") {
    const fields = {};
    for (const [k, v] of Object.entries(value)) fields[k] = firestoreValue(v);
    return { mapValue: { fields } };
  }
  return { nullValue: null };
}

function decodeFirestoreValue(v) {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decodeFirestoreValue);
  if ("mapValue" in v) return decodeFields(v.mapValue.fields || {});
  return null;
}

function decodeFields(fields = {}) {
  const result = {};
  for (const [k, v] of Object.entries(fields)) result[k] = decodeFirestoreValue(v);
  return result;
}

async function firestoreRequest(path, env, options = {}) {
  const token = await getServiceAccessToken(env);
  const url = path.startsWith("https://") ? path : `${documentsBase(env)}/${path.replace(/^\/+/, "")}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      "Authorization": `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {})
    }
  });
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch {}
  if (!response.ok) {
    const message = data.error?.message || `Firestore request failed (${response.status}).`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return data;
}

async function getDocument(path, env) {
  try {
    const doc = await firestoreRequest(path, env);
    return { id: doc.name.split("/").pop(), updateTime: doc.updateTime, data: decodeFields(doc.fields || {}) };
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

async function createDocument(path, data, env) {
  const body = { fields: encodeFields(data) };
  return firestoreRequest(path, env, { method: "PATCH", body: JSON.stringify(body) });
}

function encodeFields(data) {
  const fields = {};
  for (const [k, v] of Object.entries(data)) fields[k] = firestoreValue(v);
  return fields;
}

async function patchDocument(path, data, env, updateTime = null, deleteFields = []) {
  const fields = encodeFields(data);
  const url = new URL(`${documentsBase(env)}/${path.replace(/^\/+/, "")}`);
  for (const key of Object.keys(fields)) url.searchParams.append("updateMask.fieldPaths", key);
  for (const key of deleteFields) url.searchParams.append("updateMask.fieldPaths", key);
  if (updateTime) url.searchParams.set("currentDocument.updateTime", updateTime);
  const body = { fields };
  return firestoreRequest(url.toString(), env, { method: "PATCH", body: JSON.stringify(body) });
}

async function listDocuments(collectionPath, env, pageSize = 1000) {
  const all = [];
  let pageToken = "";
  do {
    const url = new URL(`${documentsBase(env)}/${collectionPath}`);
    url.searchParams.set("pageSize", String(pageSize));
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const data = await firestoreRequest(url.toString(), env);
    for (const doc of data.documents || []) {
      all.push({ id: doc.name.split("/").pop(), updateTime: doc.updateTime, data: decodeFields(doc.fields || {}) });
    }
    pageToken = data.nextPageToken || "";
  } while (pageToken && all.length < 10000);
  return all;
}

async function createRecipientIfMissing(path, data, env) {
  const token = await getServiceAccessToken(env);
  const url = new URL(`${documentsBase(env)}/${path}`);
  // Firestore createDocument endpoint uses documentId and returns ALREADY_EXISTS on duplicates.
  const parts = path.split("/");
  const id = parts.pop();
  const collection = parts.join("/");
  const createUrl = new URL(`${documentsBase(env)}/${collection}`);
  createUrl.searchParams.set("documentId", id);
  const response = await fetch(createUrl.toString(), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ fields: encodeFields(data) })
  });
  const body = await response.text();
  if (response.ok) return true;
  let parsed = {};
  try { parsed = JSON.parse(body); } catch {}
  if (response.status === 409 || parsed.error?.status === "ALREADY_EXISTS") return false;
  throw new Error(parsed.error?.message || `Could not create campaign recipient (${response.status}).`);
}

/* ------------------------------- Brevo mail ----------------------------- */

async function sendBrevoEmail({ to, subject, textContent, htmlContent }, env) {
  const apiKey = cleanHeaderValue(requiredEnv(env, "BREVO_API_KEY"), "BREVO_API_KEY");
  const senderEmail = cleanHeaderValue(requiredEnv(env, "BREVO_SENDER_EMAIL"), "BREVO_SENDER_EMAIL");
  if (!isValidEmail(senderEmail)) throw new Error("BREVO_SENDER_EMAIL must be a verified email address.");
  const senderName = String(env.BREVO_SENDER_NAME || "Ijmatics").trim();
  const response = await fetch(BREVO_ENDPOINT, {
    method: "POST",
    headers: {
      "accept": "application/json",
      "content-type": "application/json",
      "api-key": apiKey
    },
    body: JSON.stringify({
      sender: { name: senderName || "Ijmatics", email: senderEmail },
      to: [{ email: to }],
      subject,
      textContent,
      htmlContent
    })
  });
  const bodyText = await response.text();
  let data = {};
  try { data = bodyText ? JSON.parse(bodyText) : {}; } catch {}
  if (!response.ok) {
    const error = new Error(`Brevo rejected the email (${response.status}): ${data.message || bodyText || "Unknown provider error"}`.slice(0, 700));
    error.status = response.status;
    throw error;
  }
  return data;
}

/* ----------------------------- Campaign API ----------------------------- */

async function campaignApi(request, env, ctx) {
  try {
    await verifyAdmin(request, env);
  } catch (error) {
    return jsonResponse({ error: error.message }, 401);
  }

  let body;
  try { body = await request.json(); } catch { return jsonResponse({ error: "Invalid JSON request." }, 400); }
  const action = String(body.action || "");

  if (action === "test") {
    const subject = validateSubject(body.subject);
    const message = validateMessage(body.message);
    try {
      await sendBrevoEmail({
        to: TEST_RECIPIENT,
        subject: `[Ijmatics test] ${subject}`,
        textContent: `${message}\n\nThis is an administrator test email. It was not sent to students.`,
        htmlContent: `<div style="font-family:Arial,sans-serif;line-height:1.6"><p>${htmlEscape(message).replace(/\n/g, "<br>")}</p><hr><p style="color:#777;font-size:12px">Administrator test email. No students were emailed.</p></div>`
      }, env);
      return jsonResponse({ ok: true, message: `Test email accepted by Brevo for ${TEST_RECIPIENT}.` });
    } catch (error) {
      return jsonResponse({ error: error.message, stage: "brevo-send" }, 502);
    }
  }

  if (action === "history") {
    try {
      const docs = await listDocuments(CAMPAIGN_COLLECTION, env, 1000);
      docs.sort((a, b) => millis(b.data.createdAt) - millis(a.data.createdAt));
      return jsonResponse({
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
    } catch (error) {
      return jsonResponse({ error: error.message }, 500);
    }
  }

  if (action === "create") {
    let subject, message;
    try {
      subject = validateSubject(body.subject);
      message = validateMessage(body.message);
    } catch (error) {
      return jsonResponse({ error: error.message }, 400);
    }
    const delaySeconds = Number(body.delaySeconds || 0);
    if (!Number.isInteger(delaySeconds) || delaySeconds < 0 || delaySeconds > 30 * 24 * 3600 ||
        (delaySeconds > 0 && delaySeconds < 60)) {
      return jsonResponse({ error: "Scheduled delay must be between 1 minute and 30 days." }, 400);
    }
    const id = crypto.randomUUID();
    const createdAt = new Date();
    const sendAfter = new Date(createdAt.getTime() + delaySeconds * 1000);
    const campaign = {
      subject,
      message,
      status: delaySeconds > 0 ? "scheduled" : "preparing",
      createdAt,
      sendAfter,
      delaySeconds,
      recipientCount: 0,
      acceptedCount: 0,
      sentCount: 0,
      failedCount: 0,
      pendingCount: 0,
      uncertainCount: 0,
      createdBy: "verified-admin",
      snapshotComplete: false,
      nextAttemptAt: null
    };
    try {
      await createDocument(`${CAMPAIGN_COLLECTION}/${id}`, campaign, env);
      if (delaySeconds === 0) ctx.waitUntil(processCampaign(id, env));
      return jsonResponse({ ok: true, campaignId: id, status: campaign.status, sendAfter: sendAfter.toISOString() });
    } catch (error) {
      return jsonResponse({ error: `Could not create campaign: ${error.message}` }, 500);
    }
  }

  return jsonResponse({ error: "Unsupported campaign action." }, 400);
}

function validateSubject(value) {
  const subject = String(value || "").trim();
  if (!subject || subject.length > 150 || /[\r\n]/.test(subject)) throw new Error("Enter a subject of 1–150 characters on one line.");
  return subject;
}

function validateMessage(value) {
  const message = String(value || "").trim();
  if (!message || message.length > 10000) throw new Error("Enter a message of 1–10,000 characters.");
  return message;
}

/* --------------------------- Student eligibility ------------------------ */

function eligibleStudent(doc, env) {
  const u = doc.data || {};
  const email = String(u.email || "").trim();
  const role = String(u.role || "student").toLowerCase();
  const status = String(u.status || "active").toLowerCase();
  const adminEmail = String(env.IJMATICS_ADMIN_EMAIL || ADMIN_EMAIL_DEFAULT).trim().toLowerCase();
  if (!isValidEmail(email)) return false;
  if (role !== "student" && role !== "") return false;
  if (email.toLowerCase() === adminEmail) return false;
  if (status === "suspended" || status === "disabled" || status === "inactive" || status === "deleted") return false;
  if (u.emailMarketingOptOut === true || u.emailUnsubscribed === true) return false;
  return true;
}

async function prepareRecipients(campaignId, env) {
  const campaignPath = `${CAMPAIGN_COLLECTION}/${campaignId}`;
  const users = await listDocuments(USERS_COLLECTION, env, 1000);
  const eligible = users.filter(doc => eligibleStudent(doc, env));
  let created = 0;
  for (const user of eligible) {
    const recipientPath = `${campaignPath}/recipients/${user.id}`;
    const inserted = await createRecipientIfMissing(recipientPath, {
      uid: user.id,
      email: String(user.data.email).trim(),
      displayName: String(user.data.displayName || user.data.publicName || "Student"),
      status: "queued",
      attempts: 0,
      createdAt: new Date(),
      nextAttemptAt: null
    }, env);
    if (inserted) created++;
  }
  const freshCampaign = await getDocument(campaignPath, env);
  const recipientDocs = await listDocuments(`${campaignPath}/recipients`, env, 1000);
  const queued = recipientDocs.filter(x => ["queued", "retry"].includes(x.data.status)).length;
  await patchDocument(campaignPath, {
    snapshotComplete: true,
    recipientCount: recipientDocs.length,
    pendingCount: queued,
    status: recipientDocs.length ? "sending" : "completed_no_recipients",
    snapshotAt: new Date(),
    updatedAt: new Date()
  }, env, freshCampaign?.updateTime || null);
  return recipientDocs.length;
}

/* ------------------------------ Send engine ------------------------------ */

function millis(value) {
  if (!value) return 0;
  const n = typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(n) ? n : 0;
}

function isDue(value) {
  return !value || millis(value) <= Date.now();
}

async function processCampaign(campaignId, env) {
  const campaignPath = `${CAMPAIGN_COLLECTION}/${campaignId}`;
  let campaignDoc;
  try {
    campaignDoc = await getDocument(campaignPath, env);
    if (!campaignDoc) return;
    let campaign = campaignDoc.data;
    if (["sent", "completed_with_errors", "completed_no_recipients", "needs_review"].includes(campaign.status)) return;
    if (!isDue(campaign.sendAfter)) return;

    // A short lease prevents concurrent cron/immediate invocations from processing the same campaign.
    const leaseUntil = millis(campaign.leaseUntil);
    if (leaseUntil > Date.now()) return;
    const leaseToken = crypto.randomUUID();
    try {
      await patchDocument(campaignPath, {
        leaseToken,
        leaseUntil: new Date(Date.now() + 55 * 1000),
        status: campaign.snapshotComplete ? "sending" : "preparing",
        updatedAt: new Date()
      }, env, campaignDoc.updateTime);
    } catch (error) {
      if (error.status === 409 || /FAILED_PRECONDITION/i.test(error.message)) return;
      throw error;
    }

    campaignDoc = await getDocument(campaignPath, env);
    campaign = campaignDoc.data;
    if (!campaign.snapshotComplete) {
      await prepareRecipients(campaignId, env);
      campaignDoc = await getDocument(campaignPath, env);
      campaign = campaignDoc.data;
    }

    await processRecipientBatch(campaignId, env, leaseToken);
  } catch (error) {
    console.error("Campaign processing failed:", campaignId, safeError(error));
    try {
      const latest = await getDocument(campaignPath, env);
      if (latest && !["sent", "completed_with_errors", "completed_no_recipients"].includes(latest.data.status)) {
        await patchDocument(campaignPath, {
          status: "needs_review",
          lastError: String(error.message || error).slice(0, 500),
          leaseUntil: null,
          updatedAt: new Date()
        }, env, latest.updateTime);
      }
    } catch (inner) {
      console.error("Could not record campaign error:", safeError(inner));
    }
  }
}

async function processRecipientBatch(campaignId, env, leaseToken) {
  const campaignPath = `${CAMPAIGN_COLLECTION}/${campaignId}`;
  const recipients = await listDocuments(`${campaignPath}/recipients`, env, 1000);
  const now = Date.now();
  const due = recipients.filter(r =>
    (r.data.status === "queued" || r.data.status === "retry") &&
    isDue(r.data.nextAttemptAt)
  ).slice(0, MAX_RECIPIENTS_PER_TICK);

  for (const recipient of due) {
    const path = `${campaignPath}/recipients/${recipient.id}`;
    const latestCampaign = await getDocument(campaignPath, env);
    if (!latestCampaign || latestCampaign.data.leaseToken !== leaseToken) return;

    const attempts = Number(recipient.data.attempts || 0) + 1;
    // Persist "sending" before calling Brevo. If execution stops here, do not blindly resend.
    try {
      await patchDocument(path, {
        status: "sending",
        attempts,
        lastAttemptAt: new Date(),
        updatedAt: new Date()
      }, env, recipient.updateTime);
    } catch (error) {
      if (error.status === 409 || /FAILED_PRECONDITION/i.test(error.message)) continue;
      throw error;
    }

    const fresh = await getDocument(path, env);
    const email = String(fresh?.data.email || recipient.data.email || "").trim();
    const displayName = String(fresh?.data.displayName || "Student");
    if (!isValidEmail(email)) {
      await patchDocument(path, { status: "failed", lastError: "Invalid recipient email.", updatedAt: new Date() }, env);
      continue;
    }

    const campaign = latestCampaign.data;
    const uid = recipient.id;
    const unsubscribeUrl = await makeUnsubscribeUrl(uid, env);
    const plain = `${campaign.message}\n\nTo stop receiving Ijmatics email announcements, unsubscribe here:\n${unsubscribeUrl}`;
    const html = `<div style="font-family:Arial,sans-serif;line-height:1.65;color:#222"><p>Hello ${htmlEscape(displayName)},</p><div>${htmlEscape(campaign.message).replace(/\n/g, "<br>")}</div><hr><p style="font-size:12px;color:#666">You are receiving this message because you have an Ijmatics student account. <a href="${htmlEscape(unsubscribeUrl)}">Unsubscribe</a></p></div>`;

    try {
      const result = await sendBrevoEmail({ to: email, subject: campaign.subject, textContent: plain, htmlContent: html }, env);
      await patchDocument(path, {
        status: "sent",
        sentAt: new Date(),
        brevoMessageId: String(result.messageId || ""),
        lastError: null,
        updatedAt: new Date()
      }, env);
    } catch (error) {
      const status = Number(error.status || 0);
      if (status === 429 && attempts <= RETRY_MINUTES.length) {
        const wait = RETRY_MINUTES[attempts - 1] || 15;
        await patchDocument(path, {
          status: "retry",
          nextAttemptAt: new Date(Date.now() + wait * 60000),
          lastError: String(error.message).slice(0, 500),
          updatedAt: new Date()
        }, env);
      } else if (status >= 400 && status < 500 && status !== 408) {
        await patchDocument(path, {
          status: "failed",
          lastError: String(error.message).slice(0, 500),
          updatedAt: new Date()
        }, env);
      } else {
        // Network errors, timeouts, 5xx and 408 have uncertain delivery outcome.
        await patchDocument(path, {
          status: "uncertain",
          lastError: String(error.message || error).slice(0, 500),
          updatedAt: new Date()
        }, env);
      }
    }
  }

  await refreshCampaignCounts(campaignId, env, leaseToken);
}

async function refreshCampaignCounts(campaignId, env, leaseToken) {
  const campaignPath = `${CAMPAIGN_COLLECTION}/${campaignId}`;
  const campaignDoc = await getDocument(campaignPath, env);
  if (!campaignDoc || campaignDoc.data.leaseToken !== leaseToken) return;
  const recipients = await listDocuments(`${campaignPath}/recipients`, env, 1000);
  const count = status => recipients.filter(r => r.data.status === status).length;
  const sent = count("sent");
  const failed = count("failed");
  const uncertain = count("uncertain");
  const queued = count("queued") + count("retry");
  const sending = count("sending");
  const pending = queued + sending;
  let status = "sending";
  if (pending === 0 && uncertain > 0) status = "needs_review";
  else if (pending === 0 && failed > 0) status = "completed_with_errors";
  else if (pending === 0 && sent === recipients.length) status = "sent";
  else if (recipients.length === 0) status = "completed_no_recipients";

  const patch = {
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
  };
  await patchDocument(campaignPath, patch, env, campaignDoc.updateTime);
  if (pending > 0 && status === "sending") {
    // Cron resumes the campaign on the next minute; release the lease now.
    return;
  }
}

async function runScheduler(env) {
  try {
    const campaigns = await listDocuments(CAMPAIGN_COLLECTION, env, 1000);
    const due = campaigns
      .filter(c => ["scheduled", "preparing", "sending"].includes(c.data.status) && isDue(c.data.sendAfter))
      .sort((a, b) => millis(a.data.sendAfter) - millis(b.data.sendAfter))
      .slice(0, MAX_CAMPAIGNS_PER_TICK);
    for (const campaign of due) await processCampaign(campaign.id, env);
  } catch (error) {
    console.error("Scheduler failed:", safeError(error));
  }
}

/* ------------------------------ Unsubscribe ------------------------------ */

async function hmacToken(uid, env) {
  const secret = requiredEnv(env, "EMAIL_UNSUBSCRIBE_SECRET");
  const key = await crypto.subtle.importKey("raw", utf8(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, utf8(uid));
  return b64url(signature);
}

async function verifyUnsubscribeToken(uid, token, env) {
  if (!uid || !token) return false;
  const expected = await hmacToken(uid, env);
  if (expected.length !== token.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  return mismatch === 0;
}

async function makeUnsubscribeUrl(uid, env) {
  const token = await hmacToken(uid, env);
  const url = new URL("/unsubscribe", WORKER_ORIGIN);
  url.searchParams.set("uid", uid);
  url.searchParams.set("token", token);
  return url.toString();
}

async function unsubscribePage(uid, token, env) {
  const valid = await verifyUnsubscribeToken(uid, token, env).catch(() => false);
  if (!valid) return `<!doctype html><html><meta charset="utf-8"><title>Ijmatics unsubscribe</title><body style="font-family:Arial;padding:32px"><h2>Invalid unsubscribe link</h2><p>Please use the link from your Ijmatics email.</p></body></html>`;
  return `<!doctype html><html><meta charset="utf-8"><title>Unsubscribe from Ijmatics</title><body style="font-family:Arial,sans-serif;max-width:560px;margin:50px auto;padding:20px;line-height:1.6"><h2>Ijmatics email preferences</h2><p>Confirm that you want to stop receiving Ijmatics email announcements.</p><form method="post" action="/unsubscribe"><input type="hidden" name="uid" value="${htmlEscape(uid)}"><input type="hidden" name="token" value="${htmlEscape(token)}"><button style="padding:12px 18px;background:#007b83;color:white;border:0;border-radius:6px">Unsubscribe</button></form></body></html>`;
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
  if (!await verifyUnsubscribeToken(uid, token, env).catch(() => false)) {
    return htmlResponse("<!doctype html><html><body style='font-family:Arial;padding:30px'><h2>Invalid unsubscribe link</h2></body></html>", 400);
  }
  try {
    await patchDocument(`${USERS_COLLECTION}/${uid}`, {
      emailMarketingOptOut: true,
      emailUnsubscribed: true,
      emailUnsubscribedAt: new Date()
    }, env);
    return htmlResponse("<!doctype html><html><meta charset='utf-8'><body style='font-family:Arial,sans-serif;max-width:560px;margin:50px auto;padding:20px;line-height:1.6'><h2>You have been unsubscribed</h2><p>You will no longer receive Ijmatics email announcements.</p></body></html>");
  } catch (error) {
    return htmlResponse(`<p>We could not update your preferences: ${htmlEscape(error.message)}</p>`, 500);
  }
}
'''
path = "/mnt/data/worker.js"
with open(path, "w", encoding="utf-8") as f:
    f.write(worker_code)
print(f"Created {path} ({len(worker_code.splitlines())} lines, {len(worker_code)} characters).")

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
      if (url.pathname === "/api/mcq" && request.method === "POST") {
        return await mcqApi(request, env);
      }
      if (url.pathname === "/api/campaign" && request.method === "POST") {
        return await campaignApi(request, env, ctx);
      }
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
    "Access-Control-Allow-Origin": "https://ijmatics.geminilaunch.org",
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

/* Smart MCQ API — AI parsing and student approval queue */
async function mcqApi(request, env) {
  let claims;
  try {
    const match = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i);
    if (!match) return json({ error: "Sign in before using Smart MCQ." }, 401);
    claims = await verifyIdToken(match[1], env);
  } catch (e) {
    return json({ error: e.message || "Authentication failed." }, 401);
  }
  let body;
  try { body = await request.json(); } catch {
    return json({ error: "Invalid JSON request." }, 400);
  }
  const action = String(body.action || "");
  const email = String(claims.email || "").toLowerCase();
  const isAdmin = !!claims.email_verified &&
    email === String(env.IJMATICS_ADMIN_EMAIL || ADMIN_DEFAULT).trim().toLowerCase();
  if (["parse", "pending", "approve", "reject"].includes(action) && !isAdmin) {
    return json({ error: "Only the verified Ijmatics administrator can perform this action." }, 403);
  }

  if (action === "parse" || action === "submit") {
    const rawText = String(body.text || "").trim();
    if (!rawText || rawText.length > 25000) {
      return json({ error: "Paste MCQ text (maximum 25,000 characters)." }, 400);
    }
    try {
      const questions = await parseMcqText(rawText, env);
      if (!questions.length) return json({ error: "No MCQs could be identified. Include question text and options." }, 422);
      if (action === "parse") return json({ ok: true, questions });
      const id = crypto.randomUUID();
      await createRecipient("mcqSubmissions/" + id, {
        uid: claims.sub,
        email: email,
        displayName: String(claims.name || claims.email || "Student").slice(0, 100),
        rawText,
        questions,
        status: "pending",
        createdAt: new Date().toISOString()
      }, env);
      return json({ ok: true, id, count: questions.length, message: "Your MCQs were submitted for administrator review." });
    } catch (e) {
      console.error("Smart MCQ parse failed:", safeError(e));
      return json({ error: e.message || "MCQ parsing failed." }, e.status || 502);
    }
  }

  if (action === "pending") {
    try {
      const docs = await listDocs("mcqSubmissions", env, 200);
      const submissions = docs
        .filter(x => x.data.status === "pending")
        .sort((a, b) => String(b.data.createdAt || "").localeCompare(String(a.data.createdAt || "")))
        .slice(0, 100)
        .map(x => ({
          id: x.id, email: x.data.email || "", displayName: x.data.displayName || "Student",
          count: Array.isArray(x.data.questions) ? x.data.questions.length : 0,
          createdAt: x.data.createdAt || "", rawText: x.data.rawText || "",
          questions: Array.isArray(x.data.questions) ? x.data.questions : []
        }));
      return json({ ok: true, submissions });
    } catch (e) {
      return json({ error: e.message || "Could not load submissions." }, 502);
    }
  }

  if (action === "approve" || action === "reject") {
    const id = String(body.id || "").trim();
    if (!/^[a-f0-9-]{20,40}$/i.test(id)) return json({ error: "Invalid submission ID." }, 400);
    try {
      const doc = await getDoc("mcqSubmissions/" + id, env);
      if (!doc) return json({ error: "Submission not found." }, 404);
      if (doc.data.status !== "pending") return json({ error: "This submission has already been reviewed." }, 409);
      let reviewedQuestions = Array.isArray(doc.data.questions) ? doc.data.questions : [];
      if (action === "approve") {
        try { reviewedQuestions = normalizeMcqQuestions(body.questions); }
        catch (e) { return json({ error: e.message || "Invalid reviewed questions." }, 400); }
        if (reviewedQuestions.length !== (Array.isArray(doc.data.questions) ? doc.data.questions.length : 0)) {
          return json({ error: "Keep the same number of questions when reviewing a submission." }, 400);
        }
      }
      const status = action === "approve" ? "approved" : "rejected";
      const update = { status, reviewedAt: new Date().toISOString(), reviewedBy: email };
      if (action === "approve") update.questions = reviewedQuestions;
      await patchDoc("mcqSubmissions/" + id, update, env, doc.updateTime);
      return json({
        ok: true, status, questions: reviewedQuestions,
        message: status === "approved" ? "Submission approved. Review the questions and publish through the existing test editor." : "Submission rejected."
      });
    } catch (e) {
      return json({ error: e.message || "Could not update submission." }, e.status || 502);
    }
  }
  return json({ error: "Unknown Smart MCQ action." }, 400);
}

function normalizeMcqQuestions(value) {
  if (!Array.isArray(value) || !value.length || value.length > 80) {
    throw new Error("A reviewed submission must contain 1–80 questions.");
  }
  return value.map((item, index) => {
    const question = String(item?.question || "").trim().slice(0, 2000);
    const options = Array.isArray(item?.options)
      ? item.options.slice(0, 4).map(x => String(x || "").trim().slice(0, 1000))
      : [];
    const rawAnswer = String(item?.answer || "").trim().toUpperCase();
    const explanation = String(item?.explanation || "").trim().slice(0, 3000);
    if (!question || options.length !== 4 || options.some(x => !x)) {
      throw new Error("Question " + (index + 1) + " must have text and four complete options.");
    }
    if (rawAnswer && !/^[ABCD]$/.test(rawAnswer)) {
      throw new Error("Question " + (index + 1) + " has an invalid answer. Use A, B, C, D or leave it unconfirmed.");
    }
    return { question, options, answer: rawAnswer || null, explanation };
  });
}

async function parseMcqText(rawText, env) {
  const apiKey = headerValue(setting(env, "OPENAI_API_KEY"), "OPENAI_API_KEY");
  const model = String(env.OPENAI_MODEL || "gpt-4o-mini").trim();
  const prompt = [
    "Extract only multiple-choice questions from the supplied text.",
    "Return one JSON object with a single property: questions, an array.",
    "Each question must have: question (string), options (exactly four strings in A,B,C,D order), answer (A/B/C/D or null), explanation (string).",
    "Preserve the source wording and option wording. Do not create, rewrite, complete, or guess questions or options.",
    "If an option is absent, do not invent it; skip that incomplete question.",
    "If the correct answer is not explicitly supplied or unambiguously marked in the source, set answer to null. Never guess an answer.",
    "If no explanation is supplied, use an empty string. Do not invent explanations.",
    "Ignore headings, answer-key-only lines, and unrelated prose. Keep question order. Return at most 80 questions.",
    "Output valid JSON only."
  ].join(" ");
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: prompt },
        { role: "user", content: rawText }
      ]
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error?.message || "OpenAI could not parse the MCQs.");
    err.status = response.status === 401 ? 503 : 502;
    throw err;
  }
  const content = data.choices?.[0]?.message?.content || "";
  let parsed;
  try { parsed = JSON.parse(content); } catch {
    throw new Error("AI returned an unreadable response. Please try a shorter paste.");
  }
  if (!Array.isArray(parsed.questions)) throw new Error("AI response did not contain a questions list.");
  return parsed.questions.slice(0, 80).map(q => {
    const options = Array.isArray(q.options) ? q.options.slice(0, 4).map(x => String(x || "").trim()) : [];
    const letter = String(q.answer || "").trim().toUpperCase();
    return {
      question: String(q.question || "").trim().slice(0, 2000),
      options,
      answer: /^[ABCD]$/.test(letter) ? letter : null,
      explanation: String(q.explanation || "").trim().slice(0, 3000)
    };
  }).filter(q => q.question && q.options.length === 4 && q.options.every(Boolean));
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
      return json({ ok: true, message: `Test email accepted by Brevo for ${TEST_RECIPIENT}.` });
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

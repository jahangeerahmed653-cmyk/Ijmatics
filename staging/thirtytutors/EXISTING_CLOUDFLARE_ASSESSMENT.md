# Existing Cloudflare staging worker assessment

Checked: 12 December 2026
Worker: `janaiworker-staging`
Repository branch: `ai-tutor-reliability-staging`
This file began as a read-only assessment. A dedicated tutor route was subsequently added to the staging Worker only; no production resource or secret value was changed.

## Confirmed deployed configuration

Cloudflare's live architecture inspection confirms the Worker is deployed on its workers.dev hostname and has a Workers AI binding. No custom domain or route was reported in the inspected configuration.

A read-only settings inspection confirms these bindings exist:
- `AI` (Workers AI binding)
- `GEMINI_API_KEY` (secret binding; value was not read)
- `GEMINI_MODEL` (plain-text model setting)
- `FIREBASE_WEB_API_KEY`, `FIREBASE_PROJECT_ID`, `ADMIN_EMAIL` and site-origin settings
- B2 storage configuration, including secret bindings

The secret values were not retrieved, displayed, or changed.

## Current tutor routes on staging

The staging Worker source now includes:
- `/student-tutor`: validates a Firebase ID token, requires a verified email, limits request sizes/history, calls Gemini server-side and returns a text reply.
- `/student-live-token`: validates the same student identity, issues a short-lived, single-use Gemini Live ephemeral token, applies a best-effort per-student in-memory issuance limit, and constrains the model/session configuration. The permanent Gemini key stays server-side.
- Existing admin `/chat` functionality remains a separate route; student routes do not expose admin tools or D1 writes.

The Live client connects directly to Gemini using the short-lived token, streams 16 kHz PCM audio, receives native audio/transcriptions, and handles session resumption/context compression. This is an original Ijmatics implementation, not the ThirtyTutors Python/FastAPI server.

## Safe implementation decision

Keep the tutor on staging until the Android acceptance checklist passes. Do not point an iframe at the upstream ThirtyTutors server. Do not expose any secret to browser code. Do not add production origins or modify production Workers.

## Current truth

The two tutor routes are deployed on `janaiworker-staging` and the corresponding client code is on `ai-tutor-reliability-staging`. The browser-side script passes JavaScript syntax checks and the Worker content update passed Cloudflare validation. No verified-student end-to-end text or Live voice test has yet been performed. Production site, production Worker and Firebase production data remain unchanged. This file records verified configuration only, not a completed integration.

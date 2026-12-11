# Existing Cloudflare staging worker assessment

Checked: 12 December 2026
Worker: `janaiworker-staging`
Repository branch: `ai-tutor-reliability-staging`
This is a read-only assessment. No Worker, secret, route, domain, or production resource was changed.

## Confirmed deployed configuration

Cloudflare's live architecture inspection confirms the Worker is deployed on its workers.dev hostname and has a Workers AI binding. No custom domain or route was reported in the inspected configuration.

A read-only settings inspection confirms these bindings exist:
- `AI` (Workers AI binding)
- `GEMINI_API_KEY` (secret binding; value was not read)
- `GEMINI_MODEL` (plain-text model setting)
- `FIREBASE_WEB_API_KEY`, `FIREBASE_PROJECT_ID`, `ADMIN_EMAIL` and site-origin settings
- B2 storage configuration, including secret bindings

The secret values were not retrieved, displayed, or changed.

## What this means for the tutor

The existing Worker has AI-related configuration that may be reusable for a native Ijmatics MDCAT text tutor. The settings alone do not prove which routes are implemented, whether the Gemini secret is currently valid, whether a voice/WebSocket endpoint exists, or whether the current UI sends the required authentication and request format.

The Worker source identifies it as the Irmatics full-site AI backend, declares a Gemini text model default, authenticates Firebase ID tokens for its admin workflow, and uses the separate `ijmatics-db-staging` D1 adapter for staging data operations.

It is not the ThirtyTutors Python/FastAPI server. Do not point the ThirtyTutors iframe at this Worker without a verified compatible API. Do not expose any secret to browser code.

## Safe implementation decision

The best next step is to inspect the exact deployed Worker request handlers and the Ijmatics tutor page together, then add a dedicated authenticated MDCAT tutor route in a separate staging deployment. Keep ThirtyTutors voice/avatar hosting separate unless its Python app can be safely adapted and hosted with durable private storage.

## Current truth

No new tutor route has been deployed and no end-to-end chat or voice test has been run. The existing staging Worker and production site remain unchanged. This file records verified configuration only, not a completed integration.

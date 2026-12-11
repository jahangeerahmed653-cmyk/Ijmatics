# Existing Cloudflare staging worker assessment

Checked: 12 December 2026
Worker: `janaiworker-staging`
Repository branch: `ai-tutor-reliability-staging`
This is a read-only assessment. No Worker, secret, route, domain, or production resource was changed.

## What is already deployed

Cloudflare confirms that `janaiworker-staging` is deployed and has a Workers AI binding. Its workers.dev hostname is `janaiworker-staging.jahangeerahmedu.workers.dev`. The deployed architecture scan did not report a custom domain or route for this Worker.

The downloaded source identifies it as the Irmatics full-site AI backend. It declares a Gemini text model default (`gemini-3.8-flash`), requires a private `GEMINI_API_KEY` secret, authenticates Firebase ID tokens for its admin workflow, and calls the separate `ijmatics-db-staging` D1 adapter for staging data operations.

## What this means for the tutor

This is a useful existing staging backend for a future **text-based MDCAT tutor** if its current routes and access controls are deliberately extended and tested. It is not the ThirtyTutors Python/FastAPI server, and the presence of a Workers AI binding does not prove Gemini Live audio/WebSocket support.

Do not point the ThirtyTutors iframe at this Worker. Do not reuse its Gemini secret as a browser-side key. Do not change its deployed source until the complete source, routes, authentication, request format, and compatibility requirements have been reviewed.

## Safe implementation decision

Prefer a native Ijmatics tutor endpoint on a dedicated staging Worker route for text tutoring, or a separately hardened Python service for ThirtyTutors voice/avatar features. Keep the two systems isolated until an explicit, tested integration is ready. The existing staging worker and production site remain unchanged.

# Ijmatics AI Tutor — isolated staging work

Date: 11 December 2026

This branch is isolated from `main`. It is not configured for production deployment and contains no production credentials.

## Findings
- The V98 tutor client calls the production JanAI Worker URL. The PDF tutor also calls the production JanAI Worker URL. That client must not be deployed to a staging site until both URLs are changed to a verified staging endpoint.
- The currently named `janaiworker-staging` Worker is a separate backend and is not confirmed as the Ijmatics tutor backend. It was not modified.
- The actual Ijmatics staging database Worker is `ijmatics-db-staging`; its observed architecture is a D1 database adapter, not a live tutor service.
- V98's live-session server patch requires an `OPENAI_API_KEY` secret. It is not a no-key solution.
- The browser client has a hard 10-minute session timeout. This has deliberately not been increased because provider pricing/quota and server-side enforcement have not been verified.
- A transient WebRTC `disconnected` state immediately ends the session. Partial assistant text is buffered and may be lost if the connection ends before a transcript `done` event.

## Reliability patch
`RELIABILITY_PATCH.js` provides a reviewable, client-side recovery strategy:
- allow 8 seconds for temporary network recovery;
- clear the recovery timer after reconnection;
- retain partial tutor text on interrupted responses and connection closure;
- show a useful retry/continue status instead of silently losing the reply.

It is a patch guide, not yet wired into the V98 client. The V98 source remains unchanged in this branch.

## Speech-language decision
- Cloudflare-hosted Whisper supports Urdu and Sindhi as transcription language codes, but audio transcription is a paid-per-minute model after any free allowance and does not solve spoken output.
- OmniVoice supports Urdu and Sindhi speech generation, but its pretrained weights are CC-BY-NC (non-commercial). It must not be deployed for public/commercial Ijmatics use.
- The available Cloudflare MeloTTS / Aura voice options do not establish reliable Urdu + Sindhi spoken output.
- Therefore, no integrated voice stack is being labelled complete until both Urdu and Sindhi input/output are tested and licensing/costs are acceptable.

## Safety and deployment boundaries
- No live website, production Worker, staging Worker, API key, secret, or billing setting has been changed.
- No paid plan or paid provider has been enabled.
- Do not deploy this branch to Netlify or Cloudflare. Continue with isolated tests only after verifying a dedicated staging tutor endpoint and its exact allowed origins.
- Real-device testing is still required for Urdu, Sindhi, English, long answers, mobile network switching, and repeated sessions.

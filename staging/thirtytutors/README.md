# Ijmatics MDCAT AI Tutor — free staging implementation

## Current implementation

The original ThirtyTutors service is **not being deployed**. It is a separate Python/FastAPI voice app and needs hosting plus persistent storage. That would violate the user's zero-cost requirement.

The staging branch now uses a lightweight, text-only MDCAT tutor inside Ijmatics:

- The existing **AI Voice Tutor** page is replaced at runtime by **MDCAT AI Tutor**.
- The student selects Physics, Chemistry, Biology or Logical Reasoning and an existing chapter.
- The frontend sends the question and short in-memory conversation context to the staging Worker endpoint:
  `https://janaiworker-staging.jahangeerahmedu.workers.dev/student-tutor`
- The Worker verifies the Firebase ID token through Firebase Identity Toolkit and requires a verified email.
- Gemini is called server-side using the existing staging Worker secret. No Gemini key is exposed in browser JavaScript.
- The route has no tool declarations and cannot create or modify website records.
- The chat is held only in page memory. It is not written to Firebase or local storage.
- The existing admin-only `/chat` route remains separate and unchanged.

## Zero-cost conditions

- No Render service, paid plan, persistent disk purchase, subscription or payment is required for this text tutor.
- Gemini free-tier availability and quotas are controlled by Google and can change. This is not unlimited usage.
- Cloudflare Worker usage and account limits still apply. Check the account dashboard if usage grows.
- Do not add a paid service or enable billing for this project without explicit approval.

## Staging and production boundary

All website code changes are on `ai-tutor-reliability-staging`. The Worker endpoint is `janaiworker-staging`. The production Ijmatics website and production Worker must not be changed as part of this work.

The Worker staging origin allowlist currently includes:
`https://ijmatics-staging.geminilaunch.org`

## Student use

1. Open the staging Ijmatics website and sign in with a verified student account.
2. Choose **MDCAT AI Tutor** in the sidebar.
3. Select a subject and chapter.
4. Ask a question in Urdu, Roman Urdu or English.
5. Use **Clear chat** to reset the in-memory conversation.

If the browser reports an origin error, confirm the staging page is served from the configured staging origin. Do not add the production domain to the allowlist.

## Limitations

- Text only: no voice input, speech playback, avatar or live audio.
- The tutor is not ThirtyTutors; it is a small MDCAT-focused interface backed by the existing Gemini Worker secret.
- The conversation is not saved or synced across devices.
- A real end-to-end student test still requires opening the staging site with a verified student account and sending a test question. Do not claim that test has passed until performed.

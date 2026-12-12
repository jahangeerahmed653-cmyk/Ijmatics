# Ijmatics MDCAT AI Tutor — free staging implementation

## Isolated staging preview

- Root file `tutor-preview.html` is a standalone student sign-in preview. It uses Firebase Authentication only, does not load Firestore, and dynamically loads the root `thirtytutors-integration.js` after verified sign-in.
- The preview uses the staging Cloudflare Worker for tutor requests; the production admin AI Worker script is not included.
- Deploy the repository root as a static site so `tutor-preview.html` and `thirtytutors-integration.js` share the same root. The host's domain must be listed in Firebase Authentication's authorized domains. Do not add a new domain to production Firebase settings without approval.
- Current Cloudflare Pages preview deployment: `https://ai-tutor-reliability-staging.ijmatics-staging.pages.dev/tutor-preview.html` (latest verified deployment `ec46bfdf-fc1e-4808-9760-ea44c01ffc45`, branch `ai-tutor-reliability-staging`). Cloudflare reports all five deployment stages successful. The Pages project is separate from production; only its preview-deployment setting was enabled. The staging Worker CORS allowlist accepts the hashed `*.ijmatics-staging.pages.dev` preview host pattern. Firebase email/password sign-in still needs a real student-device test; if Firebase reports an unauthorized domain, add the exact preview hostname `b0e70e7c.ijmatics-staging.pages.dev` in Firebase Authentication → Settings → Authorized domains. Do not share a password or API secret.
- The existing GeminiLaunch `ijmatics-staging` project is a ZIP-based site and cannot be read back. Its update was denied by the account's Free-plan editing entitlement, so that live site was not changed.

## Current implementation

This is an original Ijmatics implementation inspired by publicly documented study-tutor features. The ThirtyTutors application itself is not being deployed or copied.

- The student selects Physics, Chemistry, Biology or Logical Reasoning, a chapter, a learning level (basic, Class XII + MDCAT, or MDCAT challenge) and a learning mode (concept explanation, worked example, oral MCQ or quick revision).
- Text questions go to the staging Worker endpoint: `https://janaiworker-staging.jahangeerahmedu.workers.dev/student-tutor`.
- The Worker validates the Firebase ID token, requires a verified email, caps request sizes/history and applies a best-effort per-student text-request limit.
- Gemini is called server-side; no Gemini key is exposed in browser JavaScript.
- Browser fallback voice input uses SpeechRecognition where supported. The student starts the microphone manually, reviews the transcript, then submits it.
- Live voice mode uses the free-tier-listed Gemini 3.1 Flash Live Preview model over a WebSocket for bidirectional audio streaming. The staging Worker authenticates the Firebase student and issues a short-lived, single-use Gemini ephemeral token; the long-lived Gemini API key stays server-side. Live audio uses a 16 kHz PCM microphone stream and plays the model's native audio output. Session resumption handles are retained in memory and used to reconnect when the service closes a WebSocket, within the ephemeral token's validity window.
- Browser speech synthesis can read the tutor's latest answer aloud. A stop control is provided.
- Live mode requires an explicit audio-consent checkbox, has start/stop/mute controls and automatically stops microphone capture and speech when the page is backgrounded or hidden. A local device-check panel reports secure-context, microphone API, WebSocket, audio and browser speech support without opening the microphone. Reduced-motion preferences are respected.
- An original CSS avatar animates idle, listening, thinking and speaking states. Its mouth responds to Live audio amplitude; fallback browser speech uses a simple speaking animation. It is not a full 3D model or ARKit/phoneme-accurate avatar.
- Voice language options are Urdu, English and Sindhi; actual availability depends on the browser and installed speech services. Live mode also offers eight selectable prebuilt voice names; the provider may not apply every selection consistently.
- The browser may process speech outside Ijmatics. Voice input is not continuously active.
- Study memory and revised-chapter progress are stored in browser local storage, keyed to the signed-in Firebase UID. They are device-local and do not sync to other devices or the server.
- Saved study memory is included as limited conversation context in later tutor requests. The student can view and clear it.
- The interactive quiz engine requests five MCQs from the tutor, validates the returned JSON structure, presents one question at a time, marks answers, explains them, calculates a score, and stores the latest 30 results in browser local storage for the signed-in UID. Detailed question-level answers, topic tags and explanations can be reviewed after each attempt; the tutor highlights the most-missed topics for revision and summarizes chapter mastery from recent attempts. This is a practice tool, not a secure examination. Results remain device-local and are not submitted to the LMS or visible to admins.
- The student chat is not written to Firebase or server-side persistent storage. Students can opt in to saving up to 20 chat sessions on the current device, reopen them, start a new chat, or delete all saved chats. Chat saving is off by default.
- Students can export study notes as TXT, back up/restore study memory, chapter progress, quiz results and saved conversations as JSON, or clear all local tutor data with one control. Restore checks that the backup belongs to the currently signed-in Firebase UID. Backups remain local files unless the student chooses to share them.
- The quiz page displays recent completed attempts and overall accuracy from the saved local results.
- The staging tutor endpoint does not expose admin tools or modify website records. The existing admin-only `/chat` route remains separate.

## Zero-cost conditions

- No Render service, paid hosting plan, subscription or payment is required for this implementation.
- Gemini free-tier availability and quotas are controlled by Google and can change. Usage is not unlimited. The staging Worker also applies best-effort in-memory limits to text and Live token requests. Free-tier content may be used by Google to improve its products, as disclosed in the tutor UI.
- Cloudflare Worker free-tier limits also apply.
- Do not add paid services or enable billing without explicit approval.

## Staging and production boundary

All website code changes are on `ai-tutor-reliability-staging`. The Worker endpoint is `janaiworker-staging`. Production Ijmatics and its production Worker must not be changed as part of this work.

The Worker staging origin allowlist includes the staging site origin. Do not add the production domain to the allowlist.

## Student test checklist

1. Open the staging website and sign in with a verified student account.
2. Open **MDCAT AI Tutor**, select a subject and chapter, and send a text question.
3. Test Live voice mode on Android Chrome: grant microphone permission, speak, hear the native audio response, mute/unmute, then stop the session. Background the page and confirm the mic stops.
4. Test fallback Speak question, transcript review, spoken reply and Stop voice.
5. Save a short study memory, reload the page, and confirm it remains on that device.
6. Mark a chapter revised, reload, and confirm the count remains.
7. Generate an interactive 5-MCQ quiz, answer all questions, and confirm scoring and recent-results history.
8. Export notes, download a backup, then restore it while signed in to the same account.
9. Confirm the avatar changes state during microphone input, AI processing and spoken playback.
10. Test Clear all tutor data and confirm device-local data is removed.

A live Android student test has not yet been performed. Do not describe the feature as fully end-to-end tested until this checklist is completed.

## Not implemented yet

- Full-duplex Live sessions still have provider-imposed duration and quota limits; session resumption is implemented but needs real Android testing.
- Full 3D talking avatar, phoneme-accurate lip-sync, ARKit blendshapes and expressive facial animation. The current 2D CSS avatar is a lightweight approximation.
- Server-synced student memory across devices.
- Server-synced quiz results, admin-visible analytics and integration with the LMS test manager.
- Multiple student profiles and cross-device/cloud backup. Current export and backup are local-file based.

# ThirtyTutors deployment and security review

Review date: 12 December 2026
Target: Ijmatics staging only

## Decision

**Do not publish the upstream ThirtyTutors server to the public internet in its current form.** Ijmatics has since moved beyond the earlier iframe-shell proposal: the current staging branch contains an original browser tutor and a separate authenticated Cloudflare Worker. This is still a staging implementation, not a production approval. No upstream ThirtyTutors server is deployed.

## What the upstream project actually is

ThirtyTutors describes itself as a self-hosted, real-time **language tutor** powered by Gemini Live API. It is not an MDCAT subject tutor out of the box. Its default native language, target language, lesson scenarios, correction logic, and quiz flow are designed for language learning. Adapting it to teach Sindh Board Biology, Chemistry, and Physics would require a separate prompt/content adaptation and testing pass.

The upstream README lists Windows and macOS as supported, says Linux likely works but is untested, and recommends a local desktop-style installation. Its browser-server mode is documented for development/source checkout, not as a hardened multi-user web deployment.

## Current Ijmatics staging implementation

- Browser assets are on the dedicated GitHub branch `ai-tutor-reliability-staging`; production `main` is not changed by this work.
- Text tutor and Live token routes are on the staging Cloudflare Worker. The Worker verifies Firebase ID tokens and requires verified student email before accepting student tutor requests.
- Gemini credentials remain server-side in Worker secrets; browser code contains no Gemini API key.
- Text request payloads and history are bounded. In-memory per-student request limits are best-effort only and can reset when Worker isolates restart; they are not a durable abuse-prevention system.
- Live sessions use short-lived Gemini ephemeral tokens, with explicit microphone consent, mute/stop controls and page-background shutdown.
- Study notes, saved chats, quiz results, study sessions and progress are browser-local and are not cloud-synced. Clearing browser data or changing devices can remove access unless the student exports a backup.
- Browser speech recognition and synthesis availability varies by Android browser and installed speech services. Microphone permission, Live audio playback, WebSocket reconnect and background behavior still require a real Android Chrome test.
- The isolated `tutor-preview.html` entry point loads Firebase Authentication only and does not import the Firestore SDK or the production admin AI script. The host origin still needs to be an authorized Firebase Auth domain; do not change production authorized domains without explicit approval.
- The quiz currently generates questions through Gemini and scores answers in the browser. It is a practice aid, not a secure examination system; answer keys and generated content are not protected as a high-stakes assessment.
- The animated avatar is original CSS/DOM animation, not a true 3D model or ARKit blendshape system.
- No production domain, live Ijmatics deployment, or GeminiLaunch staging replacement is authorized by this review.

## Current staging release gate

Do not replace the GeminiLaunch staging site until the bundled static files have been packaged and inspected together, the actual HTML/script integration has been verified in a browser, and the Android microphone/text/quiz flows have passed manual testing. The main Ijmatics production site must remain untouched.

## Upstream ThirtyTutors security blockers found in source

1. **No authentication boundary was found on the application routes.** The WebSocket handler at `/ws/session` accepts the browser connection directly. The REST API exposes profile CRUD and other profile operations. A one-student audience does not make a publicly reachable unauthenticated server safe.
2. **Gemini API keys are stored in the local profile JSON.** The profile creation route accepts an `api_key` field, and the profile store persists profile objects to disk. If the service is exposed without authentication, a stranger may be able to interact with profile APIs or the live-session endpoint; this is not acceptable for a student's key or conversation data.
3. **The application stores private data locally.** Profiles, Gemini key settings, SQLite conversation history, summaries, voice enrollment, and downloaded assets live in the app data directory. The host needs durable, private storage and backups.
4. **The upstream application includes desktop-oriented endpoints**, including opening local data/backup folders and restarting/updating the app. These routes need a server-mode security review before remote hosting.
5. **Cross-origin iframe sign-in and microphone/WebSocket permissions have not been tested.** Even if an access gateway is added, an embedded login flow may fail in mobile browsers because of third-party-cookie and iframe restrictions.
6. **The app is language-learning oriented.** A generic connection would not automatically make it a reliable MDCAT tutor.

## Hosting findings

Official Render references: [Free instance limitations](https://render.com/docs/free), [WebSocket support and web-service behavior](https://render.com/docs/web-services), and [persistent disks](https://render.com/docs/disks).

- Static Netlify hosting cannot run this Python/FastAPI process.
- Render's free service sleeps after 15 minutes idle, has no persistent disk on the free tier, and loses local files on spin-down. This conflicts with the app's local data and downloaded assets.
- The upstream first-run asset download is approximately 455 MB. Its Python dependencies include PyTorch, librosa, NumPy, SciPy, and pywebview; a small free web container should not be assumed to support this comfortably.
- Oracle-style self-managed VMs require an eligible account, payment-method verification, server administration, TLS, firewall configuration, patching, and persistent storage. No such VM is provisioned or verified for this project.
- No free, always-on, persistent, authenticated host has been verified here. Do not promise zero-cost 24/7 hosting.

## Safe next steps before deployment

1. Decide whether the desired use is language practice or MDCAT subject tutoring. For MDCAT, adapt and test the tutor instructions, curriculum boundaries, and assessment content rather than merely embedding the language tutor.
2. Build a dedicated server mode with authentication on every REST endpoint and the WebSocket route; enforce profile ownership; protect API keys; disable desktop-only update/restart/file-explorer endpoints in hosted mode.
3. Put data and assets on a durable private volume, with tested backups and restore.
4. Put the service behind an authenticated HTTPS access layer; verify WebSocket support and microphone permissions on Android Chrome.
5. Run security and functional tests in staging before setting the Ijmatics iframe URL.
6. Keep production Ijmatics, Firebase, Cloudflare production workers, and the main Git branch untouched until the user explicitly approves a production release.

## Current state

- The upstream ThirtyTutors Python/FastAPI server is not deployed.
- An original Ijmatics tutor client is implemented on `ai-tutor-reliability-staging` and uses the separate `janaiworker-staging` Worker.
- The staging Worker has verified-student routes for text tutoring (`/student-tutor`) and Live token provisioning (`/student-live-token`). The permanent Gemini key remains a Cloudflare secret and is not in the repository or browser code.
- Live voice uses short-lived Gemini ephemeral tokens, 16 kHz PCM WebSocket streaming, transcription, context compression and session-resumption handling. It has not yet been tested end-to-end on Android.
- Local study memory, progress, quiz results, opt-in chats and backups remain on the student's device; they are not synced to D1/Firebase.
- The current avatar is CSS-based, not a full 3D/ARKit avatar.
- No API key, password, or private student data has been added to the repository.
- No production site, production Worker, Firebase production data, or main branch has been changed.

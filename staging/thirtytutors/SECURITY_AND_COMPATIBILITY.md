# ThirtyTutors deployment and security review

Review date: 12 December 2026
Target: Ijmatics staging only

## Decision

**Do not publish the upstream ThirtyTutors server to the public internet in its current form.** The current Ijmatics work is only an iframe integration shell. No running tutor server exists, and no public URL should be configured until the blockers below are resolved.

## What the upstream project actually is

ThirtyTutors describes itself as a self-hosted, real-time **language tutor** powered by Gemini Live API. It is not an MDCAT subject tutor out of the box. Its default native language, target language, lesson scenarios, correction logic, and quiz flow are designed for language learning. Adapting it to teach Sindh Board Biology, Chemistry, and Physics would require a separate prompt/content adaptation and testing pass.

The upstream README lists Windows and macOS as supported, says Linux likely works but is untested, and recommends a local desktop-style installation. Its browser-server mode is documented for development/source checkout, not as a hardened multi-user web deployment.

## Security blockers found in source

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

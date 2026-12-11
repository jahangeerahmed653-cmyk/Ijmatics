# Ijmatics + ThirtyTutors (staging only)

## What this adds
- A new **AI Voice Tutor** item in the Ijmatics sidebar.
- A dedicated page that embeds the separately hosted ThirtyTutors web app in an iframe.
- A public URL setting in `thirtytutors-config.js`.
- No Gemini key, password, or other secret is stored in website JavaScript.

## Important: this is an integration shell, not a deployed tutor server
ThirtyTutors is a Python/FastAPI app designed to run on a machine/server. The Ijmatics static site cannot run its Python server itself. This branch does not deploy ThirtyTutors, create a Gemini API key, or activate paid services.

## ThirtyTutors requirements
The upstream README currently specifies:
- Python 3.11+
- A microphone and speakers
- A Google AI Studio Gemini API key (upstream says its free tier is sufficient, subject to Google's current limits)
- Approximately 455 MB of first-run assets
- Its own local profile/conversation storage

Upstream setup (on a computer/server with Python 3.11+):
```bash
python -m venv .venv
# Activate the environment:
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install thirtytutors
thirtytutors setup
thirtytutors --host 0.0.0.0 --port 8080
```

For a browser-served source checkout, upstream also documents:
```bash
uvicorn thirtytutors.main:app --host 0.0.0.0 --port 8080
```
The server must be reachable from the student's browser over HTTPS for microphone access and WebSocket voice sessions. Do not expose an unauthenticated server to the public internet. Use a private access layer/tunnel and strong access controls. Do not store Gemini credentials in this repository or in browser JavaScript.

## Hosting assessment (December 2026)
A free Render FastAPI service is available for experiments, but it sleeps after 15 minutes without traffic and wakes with a delay. Its free service does not include persistent disks. That is a poor fit for ThirtyTutors as-is: upstream stores profiles, API-key configuration, conversations, voice enrollment, and downloaded assets in the server's local per-user data directory. A restart/instance replacement can therefore lose user data, and the app would need a secure access layer before being exposed publicly.

The upstream project describes itself as self-hosted and says the profile/conversation data stays on the host machine. A one-student site reduces multi-user complexity but does not remove the need for private access, persistent storage, and HTTPS. Do not deploy a public unauthenticated instance or treat an ephemeral free host as reliable storage.

**Current decision:** keep this integration as a staging shell until a secure host with persistent storage and an access-control plan is available. No free always-on, persistent, secure host has been verified for this project. Do not promise uninterrupted or unlimited-free operation.

## Deployment review

Before any server is exposed, read [SECURITY_AND_COMPATIBILITY.md](./SECURITY_AND_COMPATIBILITY.md). The review found that upstream is a language-learning app and is not currently hardened for public hosting: its profile and WebSocket routes need an authentication boundary, and its profile/key/history data needs durable private storage. Do not configure a public server URL until those blockers are fixed and tested.

## Configure the embed
After a secure server is running, edit `thirtytutors-config.js`:
```js
window.IJM_THIRTYTUTORS_URL = "https://YOUR-PRIVATE-TUTOR-HOST";
```
This URL is a placeholder, not a real deployment address. Do not commit API keys or passwords.

Then open Ijmatics and choose **AI Voice Tutor**. Browser microphone permission is required. The tutor's own profile and conversation history remain in ThirtyTutors' own storage; they are not automatically synchronized to Ijmatics Firebase.

## Important limitations
- ThirtyTutors calls Google's Gemini Live API; it is not an offline/free LLM.
- Free-tier availability, quotas, and model access are controlled by Google and can change. No unlimited-free guarantee.
- The upstream project is licensed PolyForm Noncommercial 1.0.0. Do not use it for commercial activity without the required separate permission.
- This integration has not been deployed or tested against a running ThirtyTutors server yet.
- No production Ijmatics site, Firebase data, Cloudflare Worker, or live domain is changed by this branch.

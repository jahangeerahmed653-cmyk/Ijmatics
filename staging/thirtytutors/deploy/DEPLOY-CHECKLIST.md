# Deployment checklist (staging only)

1. Import this GitHub repository into a Render account.
2. Select the staging branch: ai-tutor-reliability-staging.
3. Use the Blueprint file: staging/thirtytutors/deploy/render.yaml.
4. Review the Standard instance and 2 GB persistent disk pricing before creating anything. This blueprint does not authorize billing.
5. Do not expose the service publicly until an authentication/access layer protects every page, profile, API and WebSocket route.
6. Configure Gemini credentials only through the app's protected setup or the host's secret manager. Never commit a real key.
7. Wait for build and first-run asset download to finish; then verify health, login isolation, persistence after restart, HTTPS and WebSocket voice.
8. Copy the verified HTTPS service URL into thirtytutors-config.js on this staging branch only:
   window.IJM_THIRTYTUTORS_URL = "https://YOUR-VERIFIED-HOST";
9. Test from Android Chrome and grant microphone permission only when prompted.

The service has not been deployed or security-tested. Do not put a public URL in Ijmatics until all checks pass.

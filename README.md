# Ijmatics

Ijmatics is a static educational learning platform for Physics, Chemistry and Biology.

## Free-hosting rebuild

This branch is being prepared for Cloudflare Pages (static hosting) with Firebase Spark for authentication and Firestore, and Cloudflare Workers for server-side features.

### Deploy settings

- Git repository: `jahangeerahmed653-cmyk/Ijmatics`
- Branch: `free-hosting-rebuild`
- Framework preset: `None`
- Build command: leave blank
- Build output directory: `/` (repository root)
- Root directory: leave blank

Cloudflare Pages can publish this static site directly from GitHub. Keep the existing production deployment and its branch separate.

## Required staging configuration before publishing

**Do not publish this branch as a public test site until the Firebase configuration in `index.html` has been changed from the production project to the dedicated staging Firebase project.** The current source still contains the production Firebase project ID. The Firebase web configuration is public client configuration, but it must identify the staging project so staging tests cannot write to production data.

In Firebase Console, open the staging project `irmatics-staging`, open Project settings → General → Your apps → Web app, copy its SDK configuration, and replace the `firebaseConfig` object in `index.html`. Confirm that the project ID and auth domain are the staging values before deploying.

Also verify these origins and endpoints before enabling features on the new host:

- Add the new Pages hostname to Firebase Authentication → Settings → Authorized domains.
- Set the Jan AI staging Worker `SITE_ORIGINS` to a comma-separated allowlist containing the existing staging origin and the exact new Pages origin (scheme and hostname, no trailing slash), then verify the Worker CORS response. The updated `janaiworker.js` accepts `SITE_ORIGINS` and retains `SITE_ORIGIN` as a backward-compatible single-origin fallback.
- The email test/campaign integration still references the existing email Worker. The single-test-email control is now explicitly blocked when the site is connected to `irmatics-staging`. Keep student campaigns disabled until a separate staging email Worker is configured and tested. Do not point staging tests at production email delivery.
- Confirm Firestore rules in the staging Firebase project before testing admin actions.

## Current rebuild changes

- Added the missing PWA `manifest.json` and a local SVG app icon.
- Removed four duplicate inline service-worker registrations; the existing `pwa-register.js` is the single registration point.
- Updated the service worker so the manifest is present, the offline shell has a network-first fallback, and duplicate registration is removed.
- Switched the rebuild branch's Firebase web configuration to the isolated `irmatics-staging` project; production Firebase remains unchanged.
- Blocked the email test control on staging to prevent accidental calls to the production email Worker.
- Updated the Jan AI Worker source to support a strict comma-separated `SITE_ORIGINS` allowlist while retaining the legacy `SITE_ORIGIN` setting.
- Preserved the existing Ijmatics page and its linked feature scripts as the starting point.

## Important

- This branch is separate from production.
- Do not merge it into the production branch until staging Firebase, AI CORS, admin permissions, and all key student/admin workflows have been tested.
- Free services have quotas and usage limits; this setup targets no-cost hosting within those limits, not unlimited usage.

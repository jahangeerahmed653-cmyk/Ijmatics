# Ijmatics Cloudflare Pages staging deployment

This branch prepares a separate static-hosting deployment for Ijmatics. It is intentionally based directly on `main` and contains only the hosting/PWA and staging-safety changes.

## Cloudflare Pages build settings

- Connect repository: `jahangeerahmed653-cmyk/Ijmatics`
- Production branch: `cloudflare-pages-hosting-only`
- Framework preset: `None`
- Build command: leave blank
- Build output directory: `/` (repository root)
- Root directory: leave blank

## Staging safeguards

- The frontend Firebase configuration points to the separate `irmatics-staging` Firebase project, not production.
- The single-email test action is blocked on staging so it cannot call the production email scheduler.
- The service worker caches the static application shell for offline fallback.
- No Cloudflare Worker is deployed or modified by this branch.
- No production Firebase, production website, or email scheduler configuration is changed by this branch.

## After Pages creates its hostname

1. Add the exact `*.pages.dev` hostname to the Authorized domains list in Firebase Authentication for `irmatics-staging`.
2. Configure the staging AI Worker CORS allowlist for the Pages hostname, then deploy that Worker to the staging Worker only. Do not change the production Worker.
3. Verify administrator sign-in, student sign-in, Firestore reads/writes, test submission, and AI access on staging.
4. Keep email sending disabled until a separate staging email Worker has been configured and tested.

## Important

This branch is a hosting preparation only. Creating a branch or pull request does not deploy the site. Do not merge into `main` until the staging site has been verified.


## Created staging project

- Cloudflare Pages project: `ijmatics-staging`
- Staging URL: https://ijmatics-staging.pages.dev
- Git-trigger filter: all repository paths are included for deployments.
- Production branch for this isolated Pages project: `cloudflare-pages-hosting-only`
- This is a separate Pages project; the existing production website and production domain are unchanged.

# JanAI Worker deployment notes

JanAI is deployed separately from the Ijmatics email scheduler.

- JanAI source: `janaiworker.js`
- JanAI Wrangler config: `wrangler.janai.toml`
- Existing email scheduler source/config: `worker.js` and `wrangler.toml`

**Do not deploy this feature branch to the live JanAI Worker until a separate staging Worker and staging Firebase project have passed the verification checklist below.** The current production Worker remains unchanged.

## Required runtime configuration

Configure these values on the JanAI Worker through the Cloudflare dashboard or Wrangler:

Variables:
- `SITE_ORIGIN`: the exact current Ijmatics website origin (scheme + hostname only).
- `FIREBASE_PROJECT_ID`: **required**; set it explicitly to the separate staging project ID on staging. Production must be configured explicitly as `ijmatics` only during a separately approved production deployment. The Worker refuses to access Firestore if this value is missing.
- `FIREBASE_WEB_API_KEY`: Firebase Web API key for the matching Firebase project.
- `ADMIN_EMAIL`: verified administrator email for that environment.
- `GEMINI_MODEL`: defaults to `gemini-3.8-flash` if omitted.

Secrets:
- `GEMINI_API_KEY`: required secret. Never put it in source control or browser code.
- `GROQ_API_KEY`: optional secret for the secondary provider. Do not store it as a plaintext variable.

Do not commit `.dev.vars`, `.env`, API keys, or Firebase credentials. The staging Worker must use a staging-only Gemini/Groq configuration and staging Firebase project. Never copy production secrets into staging.

The `AI` binding is declared in `wrangler.janai.toml`.

## Staging verification checklist

1. Create a separate staging Worker named `janaiworker-staging` and a separate Firebase project/database. Do not point staging at production Firestore.
2. Configure `FIREBASE_PROJECT_ID` explicitly to the staging project ID, the matching `FIREBASE_WEB_API_KEY`, exact staging `SITE_ORIGIN`, `ADMIN_EMAIL`, and staging-only AI secrets; use a staging administrator account. Missing Firebase project ID must fail closed.
3. Deploy `janaiworker.js` to the staging Worker using this config as a template, changing only the staging Worker name and staging settings.
4. Verify authentication, allowed-origin handling, routine create/update, notice create/update review, cancellation, stale-record rejection, secure unpublished test creation, private answer-key access rules, 50-question batch integrity, explicit publish, reviewed single-record deletion, and protected collections.
5. Start Firestore in production mode (not open test mode). Confirm Security Rules deny student access to `testKeys`, allow only the intended admin operations, and deny all unapproved writes. Test rules with the Emulator Suite or Rules Simulator before deployment.
6. Only after the staging checks pass should a separately reviewed production deployment be considered.

## Deployment isolation

The repository's root `wrangler.toml` continues to target the email scheduler. Do not replace it or change `worker.js` as part of JanAI deployment. Use the dedicated JanAI config for JanAI only.

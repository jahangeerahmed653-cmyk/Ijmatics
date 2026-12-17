# Smart MCQ integration

This is a review branch based on the current `main` branch. The Smart MCQ UI and API code are integrated for review only; they are **not deployed to the live Worker or enabled on the production site** by this commit.

## What it does

- Students can submit pasted MCQ text for administrator review.
- The Worker extracts question text, four options, any explicitly supplied answer, and an explanation using OpenAI.
- Missing answers remain unconfirmed; the AI prompt explicitly prohibits guessing or inventing missing questions/options/answers.
- The verified administrator can parse their own text, review student submissions, edit extracted questions, and load approved questions into the existing test editor.
- Approval does not publish a test. The administrator must still select subject/chapter, review the answer key, and publish through the existing editor.

## Required Worker configuration before deployment

On the existing `ijmatics-email-scheduler` Worker:

- Add `OPENAI_API_KEY` as a **secret**. Never put it in this repository or browser code.
- Optional plain-text variable: `OPENAI_MODEL` (defaults to `gpt-4o-mini`).
- Preserve the existing `FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_PROJECT_ID=ijmatics`, and `IJMATICS_ADMIN_EMAIL=jahangeerahmedu@gmail.com` settings.
- The API CORS allow-origin is currently `https://ijmatics.geminilaunch.org`; confirm that this is the actual production site origin before enabling the feature.

The Worker uses the existing Firebase service-account Firestore helper and writes submissions to `mcqSubmissions`. The service account must have permission to create, list, read, and update documents in that collection. Do not weaken client Firestore rules to expose this queue; all queue access is performed server-side after Firebase ID-token verification.

## Important review behavior

Administrator edits made while reviewing a student submission are sent back to the Worker and persisted with the approval status. The Worker validates the edited question count, question text, four options, answer format, and field lengths before saving.

## Deployment gates

1. Review and merge this code only after the current `main` branch is tested.
2. Add the OpenAI secret in Cloudflare; it is not present in GitHub.
3. Deploy the updated Worker separately, preserving all existing email-scheduler routes, secrets, and cron triggers.
4. Test student submission, admin-only parsing, admin-only pending queue, edit-and-approve persistence, reject behavior, and existing email scheduling.
5. Test with separate student and administrator accounts before enabling the feature to all students.

The separate `ijmatics-staging` Pages project currently uses a staging Firebase configuration. This code targets the production Firebase project `ijmatics`; do not point the staging site at this production API unless a matching staging Worker and staging service account are configured.

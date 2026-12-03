# Smart MCQ setup

This feature is developed on `feature/smart-mcq-ingestion`. It is not deployed to the live site until the branch is reviewed and deployed.

## Cloudflare Worker configuration

The existing Worker `ijmatics-email-scheduler` serves the Smart MCQ API at `POST /api/mcq`.

Add this Worker secret in Cloudflare → Workers & Pages → ijmatics-email-scheduler → Settings → Variables and Secrets:

- `OPENAI_API_KEY` — an OpenAI API key. Store it as a secret; never put it in website JavaScript or GitHub.
- Optional plain-text variable `OPENAI_MODEL` — defaults to `gpt-4o-mini`.

Keep existing Firebase service-account and Brevo secrets unchanged. Smart MCQ does not use email scheduling.

## Firestore

The Worker uses the existing service-account Firestore helper and creates documents in `mcqSubmissions`. The service account needs permission to create, list, read and update documents in that collection. Only the verified administrator can review submissions through this API.

## Flow

1. A signed-in student submits pasted MCQ text. The Worker parses it and stores a pending submission.
2. The verified administrator parses their own text or reviews student submissions.
3. The administrator checks the question, four options and answer. Missing answers must be selected manually.
4. Approved questions are loaded into the existing Admin MCQ Test Editor. The administrator selects subject and chapter, reviews the questions, and publishes using the existing publish button.

Approval does not publish a test automatically. No existing tests or question banks are modified.

## Deployment and testing

- Add the Worker secret and deploy the Worker.
- Deploy this website branch to a preview environment first.
- Test with a student account and verify the submission appears in the admin review list.
- Test with the verified admin account and verify AI parsing and loading into the existing test editor.
- Do not merge into `main` until both flows and existing test publishing have been checked.

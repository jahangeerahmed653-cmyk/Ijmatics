# Ijmatics ThirtyTutors-style Tutor — Feature Parity Plan

Status: research and architecture plan; NOT a claim that these features are implemented.

Target: Android-first tutor inside Ijmatics, developed only on the `ai-tutor-reliability-staging` branch and staging services. Never deploy to production without separate explicit approval.

## Reference feature inventory

ThirtyTutors' published project describes:
- Full-duplex speech-to-speech conversation using Gemini Live.
- 3D talking avatars with lip-sync and mood-reactive facial expressions; 30 voice/persona choices.
- Push-to-talk and optional hands-free mode with speaker verification.
- Persistent conversation memory with rolling summaries, vocabulary tracking, and recurring-mistake tracking.
- In-conversation MCQ and drag-and-drop quizzes; a separate Test Yourself round.
- Study streaks, study hours, per-language stats, quiz accuracy, mastered vocabulary, milestones, and notifications.
- Multiple profiles, multiple conversations, language pairs, voice, difficulty, and roleplay scenarios.
- Beginner/intermediate/advanced levels.
- Model fallback, notes export to Word, profile ZIP backup/restore, update notifications.

Reference: https://github.com/wiss84/thirtytutors and https://pypi.org/project/thirtytutors/

## Ijmatics-specific additions

- MDCAT subjects: Physics, Chemistry, Biology, Logical Reasoning.
- Sindh Board Class XII chapter selection and syllabus-aware explanations.
- Roman Urdu, Urdu, Sindhi, and English teaching.
- Formula explanations, worked examples, diagram/image question support where technically available.
- Chapter MCQ practice, answer explanations, error notebook, spaced revision, mock tests, and exam analytics.
- PDF-based study assistance with explicit file-size and privacy controls.
- Student progress tied to the authenticated Ijmatics account, with student-only access to their own records and admin access governed by existing roles.

## Android-first adaptation

The original project documents Windows/macOS desktop use and a local browser-server option; it does not promise Android support. Ijmatics must therefore be separately designed and tested for Android Chrome:
- Responsive portrait/landscape UI and touch controls.
- Explicit microphone permission and clear mic-on state.
- Graceful fallback when browser speech/audio APIs are unavailable.
- Reconnect and interrupted-session handling.
- Lightweight avatar assets and reduced-motion option.
- No hidden recording; clear session controls and data-retention explanation.

## Implementation phases and acceptance gates

### Phase 0 — safe foundation (current)
- Keep existing Firebase sign-in and verified-email checks.
- Keep Gemini credentials server-side in the staging Worker.
- Keep the current text tutor working as fallback.
- Add no production routes, secrets, billing, or data writes.
- Confirm no paid services or billing are enabled.

### Phase 1 — mobile voice MVP
- Browser microphone capture with push-to-talk.
- Speech-to-text and spoken reply using browser-supported speech APIs where available.
- Captions/transcript and mute/stop controls.
- Clear fallback to text-only mode.
- Test on Android Chrome with a verified student account.
Acceptance: user can ask a question by voice, see transcript, hear answer, stop audio, and continue by text.

### Phase 2 — real-time speech-to-speech
- Evaluate Gemini Live API availability, free-tier eligibility, browser transport, session limits, and safe server-side token/session handling.
- Build a staging-only authenticated relay; never expose a permanent provider key in frontend code.
- Add reconnect and quota handling.
Acceptance: sustained two-way audio works on supported Android browsers without exposing secrets. If free-tier or platform limits block it, keep the voice MVP and explain the limitation.

### Phase 3 — avatar
- Build a lightweight original avatar UI and animation pipeline.
- Add voice-synchronised mouth movement and mood states only when reliable signals are available.
- Evaluate original/licensed avatar assets; do not copy restricted assets.
Acceptance: stable mobile performance, accessibility controls, and correct asset licensing.

### Phase 4 — memory and learning records
- Store conversation summaries, vocabulary, mistakes, quiz attempts, and preferences with student-scoped access rules.
- Give students controls to view/export/delete their tutor records.
- Avoid storing raw audio by default; do not create voiceprints unless a separately reviewed, age-appropriate privacy design is approved.
Acceptance: one student cannot read another student's data; reconnect restores permitted learning context.

### Phase 5 — quiz and test system
- Mid-session MCQ prompts, drag-and-drop word bank, Test Yourself, deduplication, mistake review, and chapter tagging.
- Reuse Ijmatics question-bank formats where possible; preserve source question wording/options.
Acceptance: scoring, explanations, and progress records match tested answers.

### Phase 6 — progress, profiles, export, fallback
- Streaks, study hours, chapter accuracy, milestones, notifications.
- Student profile/preferences and multiple tutor sessions.
- DOCX/Word notes export and ZIP data backup/restore.
- Provider/model fallback only across configured, available, policy-compliant models.
Acceptance: export/restore validation and role-based access tests pass.

## Cost and truthfulness constraints

- Aim for zero-cost tiers only. Do not enable billing, paid hosting, subscriptions, or paid APIs.
- "Free" does not mean unlimited: Gemini, Cloudflare, browser APIs, and storage quotas can change or be exhausted.
- No production changes without a separate explicit approval.
- Do not claim a feature is complete until implemented and tested on a real Android device.
- Do not call the result an exact ThirtyTutors clone; it is an original Ijmatics implementation inspired by publicly documented learning workflows.

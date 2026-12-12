# Ijmatics MDCAT AI Tutor — Feature Status and Parity Plan

Status: **in progress, staging only**. This is an original Ijmatics implementation inspired by publicly documented study-tutor workflows; it is not a copy of ThirtyTutors.

Target: Android-first tutor for Sindh Board Class XII MDCAT preparation. Work stays on `ai-tutor-reliability-staging` and `janaiworker-staging`. Do not connect or publish it to the main Ijmatics site without separate explicit approval.

## Implemented in staging code

- Authenticated text tutor route with Firebase ID-token validation and verified-email requirement.
- Gemini key remains server-side; the browser never receives the permanent key.
- Subject/chapter selection for Physics, Chemistry, Biology and Logical Reasoning, with learning-level and learning-mode controls.
- Browser speech input/output fallback where supported.
- Gemini Live API bidirectional audio over WebSocket using short-lived, single-use ephemeral tokens, explicit audio consent, start/stop/mute and background-page shutdown; local browser diagnostics check API availability without starting the microphone.
- Live voice session context includes selected subject/chapter, saved study memory and recent chat; context-window compression and session-resumption handles are enabled.
- Live voice token requests have a best-effort per-student in-memory limit; provider quotas still apply.
- Original CSS avatar with idle/listening/thinking/speaking states and audio-amplitude mouth motion. This is not a true 3D avatar.
- Device-local study notes, chapter progress, study-time timer, daily streak and total-time summaries, interactive five-question MCQ practice, answer checking, explanations, score, weak-topic review and chapter mastery summaries.
- Optional device-local multi-chat history (off by default), Word-compatible study report export, JSON backup/restore and clear-all local data control.
- Backup restore is restricted to the same Firebase UID.

## Still incomplete

- Real Android Chrome end-to-end test of text, microphone capture, Live WebSocket, audio playback, session resumption, quizzes and backup/restore.
- True 3D avatar, phoneme/viseme-accurate lip-sync, ARKit blendshapes and richer facial expressions.
- Cloud-synced memory and quiz results, server-side learning analytics, LMS test-manager integration and admin-visible progress.
- Dedicated drag-and-drop quiz engine, broader quiz formats, scheduled revision reminders and richer mastery milestones.
- Multiple student profiles and cross-device synchronization.
- True DOCX generation (current export is Word-compatible HTML `.doc`) and complete data portability validation.
- Full production security, privacy and accessibility review.

## Android-first acceptance checklist

- [ ] Sign in with a verified student account.
- [ ] Ask a text question and verify an accurate, syllabus-appropriate answer.
- [ ] Tap Check this device and record whether secure context, microphone API, WebSocket, audio engine and speech APIs are available; this check must not start the mic.
- [ ] Test browser fallback speech input and output.
- [ ] Start Live voice, speak, hear native audio, send typed text during the session, and stop.
- [ ] Confirm session resumption after a server-issued connection close.
- [ ] Save and clear study memory; reload and confirm local persistence.
- [ ] Mark a chapter revised and confirm progress persists.
- [ ] Generate a five-question quiz, complete it, and review saved mistakes.
- [ ] Enable local chat saving, reopen a saved chat, and delete saved chats.
- [ ] Export the Word-compatible study report, back up and restore data on the same UID, then test clear-all.
- [ ] Start/stop a study timer, background the page, and verify only visible study time is counted.
- [ ] Verify microphone-off state after stopping and no background recording.
- [ ] Verify free-tier quota errors are understandable and no paid billing is enabled.

## Cost and privacy constraints

- No paid hosting, paid API, subscription, Render service or billing activation.
- Gemini and Cloudflare free-tier limits can be exhausted or changed; free does not mean unlimited.
- Gemini free-tier terms may permit submitted content to be used to improve Google products. The tutor UI discloses this and tells students not to share private personal information.
- No raw audio is intentionally stored by Ijmatics. Audio is streamed to Gemini during Live sessions.
- Local notes, chats, progress and quiz results stay on the current device unless the student exports or shares a backup.
- Do not claim a feature is fully tested until it passes the Android acceptance checklist.
- Production site, production Worker, Firebase production data and main branch remain untouched.

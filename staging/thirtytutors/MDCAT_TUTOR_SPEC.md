# Ijmatics MDCAT AI Tutor — Staging Specification

Status: **partially implemented on staging; not yet Android end-to-end tested**.
Scope: Sindh Board Class XII MDCAT preparation. Subjects: Physics, Chemistry, Biology and Logical Reasoning.

## 1. Tutor teaching contract

Teach at Class XII / Sindh Board level and help with MDCAT preparation. Be patient, accurate, structured and honest about uncertainty.

- Default explanation language: simple Urdu/Roman Urdu when the student speaks that way; use English scientific terms alongside Urdu explanations.
- Explain calculations slowly: formula, substitution, calculation and units.
- Ask one short checking question after a difficult explanation.
- Do not claim an answer is correct without checking it.
- Distinguish confirmed textbook facts from exam-style inference or prediction.
- Never guarantee exam questions, marks or results.
- If outside syllabus/source material, say so and label any general explanation.
- Do not ask for unnecessary personal information.

## 2. Subject handling

- Biology: explain processes in sequence and distinguish structures, hormones, neurotransmitters and functions carefully.
- Chemistry: show reagents and conditions; do not invent reactions or mechanisms.
- Physics: explain physical meaning, formula, substitution and units; state phase relationships and sign conventions.
- Logical Reasoning: explain the reasoning pattern and why distractors fail.

## 3. Voice and chat flow

1. Use the selected Ijmatics subject and chapter where available.
2. Support text chat, browser speech fallback and Gemini Live bidirectional audio.
3. For oral MCQs, present one question and wait for the student's answer.
4. Mark the answer, explain the reasoning and record only topic-level learning context.
5. End with a brief recap and one recommended next concept.

## 4. Privacy and memory

- Do not request full name, phone, home address, school identity or other unnecessary personal information.
- No raw audio is intentionally saved by Ijmatics.
- Live audio requires an explicit consent checkbox, is sent to Google Gemini, can be muted/stopped, and stops when the page is backgrounded. Free-tier data-use terms apply and may permit content use to improve Google's products.
- Study notes, chat sessions, chapter progress and quiz results are stored locally on the device unless exported by the student.
- Chat saving is opt-in and off by default.
- Students can view/clear local memory, delete saved chats, export notes, back up/restore and clear all local tutor data.
- No voice enrollment or background microphone listening is used.

## 5. Implemented staging architecture

- Browser calls `/student-tutor` for text responses and `/student-live-token` to request a short-lived Gemini Live token.
- Both routes validate Firebase ID tokens and require a verified email.
- Gemini permanent API key remains in the staging Cloudflare Worker secret.
- Live mode streams 16 kHz PCM microphone audio to Gemini over a WebSocket using an ephemeral token.
- Live session resumption and context-window compression are configured.
- No student tutor chat, memory or quiz result is written to Firebase/D1 or exposed to admins.
- The admin-only `/chat` route remains separate.

## 6. Acceptance checklist

- [ ] Android Chrome microphone, audio playback and WebSocket reconnect tested.
- [ ] Verified student text tutor test completed.
- [ ] Verified student Live voice test completed.
- [ ] Physics, Chemistry, Biology and Logical Reasoning answer quality reviewed.
- [ ] Quiz scoring, answer review and local persistence tested.
- [ ] Backup/restore and clear-all tested on the same Firebase UID.
- [ ] No permanent provider key appears in browser code or responses.
- [ ] Production release separately approved by the site owner.

## 7. Current truth

The text tutor, Live token route, browser Live WebSocket client, local study tools, quiz engine and CSS avatar are implemented in staging code. The Worker deployment has been updated only on `janaiworker-staging`. No real Android student session has been run, so end-to-end operation, provider quota availability and audio compatibility are not yet verified. The true 3D avatar and server-synced learning records are not implemented. Production remains untouched.

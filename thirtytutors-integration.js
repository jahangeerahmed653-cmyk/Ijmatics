/* Ijmatics free MDCAT text tutor — staging only.
   Uses the authenticated student's Firebase session and the staging Cloudflare Worker.
   No API keys or conversation history are stored in this file or browser storage. */
(function () {
  "use strict";
  const page = document.getElementById("page-thirtytutors");
  if (!page) return;

  const endpoint = "https://janaiworker-staging.jahangeerahmedu.workers.dev/student-tutor";
  const navItem = document.querySelector('.sidebar li[data-page="thirtytutors"]');
  if (navItem) navItem.innerHTML = '<i class="fa-solid fa-brain"></i> MDCAT AI Tutor';

  page.innerHTML = [
    '<h1 class="title">MDCAT AI Tutor</h1>',
    '<p class="subtitle">Ask Physics, Chemistry, Biology and Logical Reasoning questions.</p>',
    '<div class="notice">Free text-based AI tutor for MDCAT practice. It uses the available Gemini free-tier quota; limits may apply. This is not a voice tutor. Your chat stays in this open session and is not saved to Ijmatics.</div>',
    '<style>',
    '#ijm-tutor-card{max-width:850px;padding:0;overflow:hidden}',
    '#ijm-tutor-controls{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:16px;border-bottom:1px solid var(--border)}',
    '#ijm-tutor-controls label{display:block;font-size:12px;font-weight:600;margin-bottom:6px}',
    '#ijm-tutor-controls select{width:100%;padding:10px;border:1px solid var(--border);border-radius:8px;background:var(--white);color:var(--text)}',
    '#ijm-tutor-messages{height:min(52vh,520px);min-height:260px;overflow:auto;padding:16px;background:var(--bg)}',
    '.ijm-tutor-msg{max-width:92%;margin:0 0 12px;padding:11px 13px;border:1px solid var(--border);border-radius:11px;background:var(--white);font-size:13px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere}',
    '.ijm-tutor-msg.user{margin-left:auto;background:#e8f5f5;border-color:#cde7e7}',
    '.ijm-tutor-msg b{display:block;color:var(--teal);font-size:11px;margin-bottom:4px}',
    '#ijm-tutor-compose{padding:14px;border-top:1px solid var(--border)}',
    '#ijm-tutor-input{width:100%;min-height:76px;resize:vertical;padding:11px;border:1px solid var(--border);border-radius:9px;background:var(--white);color:var(--text);font:inherit;font-size:13px}',
    '#ijm-tutor-actions{display:flex;gap:9px;align-items:center;flex-wrap:wrap;margin-top:9px}',
    '#ijm-tutor-status{font-size:11px;color:var(--muted)}',
    '@media(max-width:520px){#ijm-tutor-controls{grid-template-columns:1fr} .ijm-tutor-msg{max-width:98%}}',
    '</style>',
    '<div class="card" id="ijm-study-memory" style="max-width:850px;margin:12px 0;padding:14px">',
    ' <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><strong>My study memory & progress</strong><span id="ijm-progress-count" style="font-size:12px;color:var(--muted)">0 chapters revised</span></div>',
    ' <p style="font-size:11px;color:var(--muted);margin:6px 0">Saved on this device only (not synced to the cloud). Add a short note you want the tutor to remember.</p>',
    ' <textarea id="ijm-memory-notes" maxlength="2500" placeholder="Example: I understand AC resonance, but need more practice with impedance…" style="width:100%;min-height:65px;padding:10px;border:1px solid var(--border);border-radius:8px;background:var(--white);color:var(--text);font:inherit"></textarea>',
    ' <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn btn-secondary" id="ijm-memory-save" type="button">Save study memory</button><button class="btn btn-secondary" id="ijm-memory-clear" type="button">Clear memory</button><button class="btn btn-secondary" id="ijm-mark-revised" type="button">Mark chapter revised</button><button class="btn btn-secondary" id="ijm-quiz-start" type="button">Start 5 MCQ practice</button></div>',
    ' <div id="ijm-memory-status" aria-live="polite" style="font-size:11px;color:var(--muted);margin-top:7px"></div>',
    '</div>'
    '<div class="card" id="ijm-tutor-card">',
    ' <div id="ijm-tutor-controls">',
    '  <div><label for="ijm-tutor-subject">Subject</label><select id="ijm-tutor-subject"><option>Physics</option><option>Chemistry</option><option>Biology</option><option>Logical Reasoning</option></select></div>',
    '  <div><label for="ijm-tutor-chapter">Chapter</label><select id="ijm-tutor-chapter"><option value="">General / choose chapter</option></select></div>',
    ' </div>',
    ' <div id="ijm-tutor-messages" role="log" aria-live="polite"></div>',
    ' <form id="ijm-tutor-compose">',
    '  <label for="ijm-tutor-input" style="display:block;font-size:12px;font-weight:600;margin-bottom:6px">Your question</label>',
    '  <textarea id="ijm-tutor-input" maxlength="4000" placeholder="Example: Explain capacitive reactance in easy Urdu with one example…"></textarea>',
    '  <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px"><label for="ijm-voice-language">Voice language</label><select id="ijm-voice-language"><option value="ur-PK">Urdu</option><option value="en-US">English</option><option value="sd-PK">Sindhi (if supported)</option></select></div>',
'  <div id="ijm-tutor-actions"><button class="btn" id="ijm-tutor-send" type="submit">Ask tutor</button><button class="btn btn-secondary" id="ijm-tutor-mic" type="button">Speak question</button><button class="btn btn-secondary" id="ijm-tutor-stop-mic" type="button" disabled>Stop mic</button><button class="btn btn-secondary" id="ijm-tutor-stop-speech" type="button">Stop voice</button><button class="btn btn-secondary" id="ijm-tutor-reset" type="button">Clear chat</button><span id="ijm-tutor-status" aria-live="polite">Ready.</span></div>',
'  <p style="font-size:11px;color:var(--muted);margin:8px 0 0">Browser speech services may process audio outside Ijmatics. Microphone starts only when you tap Speak question.</p>',
    ' </form>',
    '</div>'
  ].join("");

  const subject = document.getElementById("ijm-tutor-subject");
  const chapter = document.getElementById("ijm-tutor-chapter");
  const messages = document.getElementById("ijm-tutor-messages");
  const form = document.getElementById("ijm-tutor-compose");
  const input = document.getElementById("ijm-tutor-input");
  const sendButton = document.getElementById("ijm-tutor-send");
  const status = document.getElementById("ijm-tutor-status");
  const resetButton = document.getElementById("ijm-tutor-reset");
  let history = [];
  let busy = false;
  const memoryBox = document.getElementById("ijm-memory-notes");
  const memoryStatus = document.getElementById("ijm-memory-status");
  const progressCount = document.getElementById("ijm-progress-count");
  function currentUid(){ const u=typeof signedInUser!=="undefined"?signedInUser:null; return u&&u.uid?String(u.uid):"guest"; }
  function memoryKey(){ return "ijmTutorStudyMemory_v1_"+currentUid(); }
  function progressKey(){ return "ijmTutorProgress_v1_"+currentUid(); }
  function readLocal(key,fallback){ try { const value=JSON.parse(localStorage.getItem(key)||"null"); return value===null?fallback:value; } catch(_){ return fallback; } }
  function loadStudyData(){ memoryBox.value=String(readLocal(memoryKey(),"")||""); const items=readLocal(progressKey(),[]); progressCount.textContent=(Array.isArray(items)?items.length:0)+" chapters revised"; }
  document.getElementById("ijm-memory-save").addEventListener("click",()=>{ if(currentUid()==="guest"){memoryStatus.textContent="Sign in to save your study memory on this device.";return;} try{localStorage.setItem(memoryKey(),memoryBox.value.trim().slice(0,2500));memoryStatus.textContent="Study memory saved on this device."; }catch(_){memoryStatus.textContent="Could not save. Check browser storage settings.";}});
  document.getElementById("ijm-memory-clear").addEventListener("click",()=>{ try{localStorage.removeItem(memoryKey());memoryBox.value="";memoryStatus.textContent="Study memory cleared from this device."; }catch(_){memoryStatus.textContent="Could not clear browser storage.";}});
  document.getElementById("ijm-mark-revised").addEventListener("click",()=>{ if(currentUid()==="guest"){memoryStatus.textContent="Sign in to track your progress.";return;} if(!chapter.value){memoryStatus.textContent="Select a chapter first.";return;} const items=readLocal(progressKey(),[]); const key=subject.value+"|"+chapter.value; if(!items.includes(key))items.push(key); try{localStorage.setItem(progressKey(),JSON.stringify(items));progressCount.textContent=items.length+" chapters revised";memoryStatus.textContent="Marked "+chapter.value+" as revised."; }catch(_){memoryStatus.textContent="Could not update progress.";}});
  document.getElementById("ijm-quiz-start").addEventListener("click",()=>{ input.value="Create a 5-question MDCAT practice quiz for "+subject.value+(chapter.value?" — "+chapter.value:"")+". Ask one MCQ at a time, wait for my answer, mark it, explain briefly, keep score, and then give me a final result with weak topics. Use Sindh Board / MDCAT level and do not repeat questions in this quiz."; input.focus(); memoryStatus.textContent="Quiz prompt ready. Tap Ask tutor to begin."; });
  loadStudyData();

  function chaptersFor(name) {
    try {
      if (typeof subjectData !== "undefined" && Array.isArray(subjectData[name])) {
        return subjectData[name].map(item => String(item[0]));
      }
    } catch (_) {}
    return [];
  }
  function refreshChapters() {
    const options = chaptersFor(subject.value);
    chapter.replaceChildren();
    const general = document.createElement("option");
    general.value = "";
    general.textContent = "General / choose chapter";
    chapter.appendChild(general);
    options.forEach(name => {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      chapter.appendChild(option);
    });
  }
  function addMessage(role, text) {
    const bubble = document.createElement("div");
    bubble.className = "ijm-tutor-msg" + (role === "user" ? " user" : "");
    const label = document.createElement("b");
    label.textContent = role === "user" ? "You" : "Ijmatics AI Tutor";
    const body = document.createElement("div");
    body.textContent = String(text || "");
    bubble.append(label, body);
    messages.appendChild(bubble);
    messages.scrollTop = messages.scrollHeight;
  }
  function setStatus(text, error) {
    status.textContent = text;
    status.style.color = error ? "#b42318" : "var(--muted)";
  }
  async function sendQuestion(event) {
    if (event) event.preventDefault();
    if (busy) return;
    const question = input.value.trim();
    if (!question) return;
    const user = typeof signedInUser !== "undefined" ? signedInUser : null;
    if (!user) {
      setStatus("Please sign in to Ijmatics first.", true);
      return;
    }
    if (user.emailVerified !== true) {
      setStatus("Please verify your email before using the tutor.", true);
      return;
    }
    const previousHistory = history.slice(-8);
    const savedMemory = currentUid()==="guest" ? "" : String(readLocal(memoryKey(),"")||"").trim();
    const questionForTutor = savedMemory ? "Student saved study memory (use only if relevant): "+savedMemory+"\n\nCurrent question: "+question : question;
    input.value = "";
    addMessage("user", question);
    history.push({ role: "user", text: question });
    busy = true;
    sendButton.disabled = true;
    setStatus("Tutor is thinking…");
    try {
      const token = await user.getIdToken();
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
        body: JSON.stringify({
          message: questionForTutor,
          subject: subject.value,
          chapter: chapter.value,
          history: previousHistory
        }),
        credentials: "omit"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || ("Tutor request failed (" + response.status + ")."));
      const reply = String(data.reply || "").trim();
      if (!reply) throw new Error("Tutor returned an empty response. Please try again.");
      addMessage("model", reply);
      history.push({ role: "model", text: reply });
      history = history.slice(-10);
      setStatus("Ready.");
      speakReply();
    } catch (error) {
      addMessage("model", "Could not get an answer: " + (error.message || "Please try again."));
      setStatus("Request failed.", true);
    } finally {
      busy = false;
      sendButton.disabled = false;
      input.focus();
    }
  }

  const micButton = document.getElementById("ijm-tutor-mic");
  const stopMicButton = document.getElementById("ijm-tutor-stop-mic");
  const stopSpeechButton = document.getElementById("ijm-tutor-stop-speech");
  const voiceLanguage = document.getElementById("ijm-voice-language");
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  function stopSpeaking(){ if ("speechSynthesis" in window) window.speechSynthesis.cancel(); }
  function speakReply(){
    if (!("speechSynthesis" in window)) { setStatus("Speech output is not supported.", true); return; }
    const replies = messages.querySelectorAll(".ijm-tutor-msg:not(.user) div");
    if (!replies.length) return;
    stopSpeaking();
    const utterance = new SpeechSynthesisUtterance(replies[replies.length-1].textContent);
    utterance.lang = voiceLanguage.value; utterance.rate = 0.92;
    utterance.onstart = () => setStatus("Speaking answer…");
    utterance.onend = () => setStatus("Ready.");
    window.speechSynthesis.speak(utterance);
  }
  function startListening(){
    if (!SpeechRecognition) { setStatus("Voice input unavailable. Please type your question.", true); return; }
    if (busy) return;
    recognition = new SpeechRecognition(); recognition.lang = voiceLanguage.value;
    recognition.continuous = false; recognition.interimResults = true;
    recognition.onstart = () => { micButton.disabled = true; stopMicButton.disabled = false; setStatus("Listening…"); };
    recognition.onresult = event => { let text = ""; for(let i=0;i<event.results.length;i++) text += event.results[i][0].transcript + " "; input.value = text.trim(); };
    recognition.onerror = event => setStatus("Microphone issue: " + event.error, true);
    recognition.onend = () => { micButton.disabled = false; stopMicButton.disabled = true; recognition = null; setStatus(input.value.trim() ? "Review your words, then tap Ask tutor." : "No speech captured. Type instead."); };
    try { recognition.start(); } catch (_) { setStatus("Could not start microphone.", true); }
  }
  micButton.addEventListener("click", startListening);
  stopMicButton.addEventListener("click", () => { if(recognition) recognition.stop(); });
  stopSpeechButton.addEventListener("click", stopSpeaking);
  subject.addEventListener("change", refreshChapters);
  chapter.addEventListener("change", () => { memoryStatus.textContent = ""; });
  form.addEventListener("submit", sendQuestion);
  resetButton.addEventListener("click", () => {
    if (busy) return;
    stopSpeaking(); if (recognition) recognition.abort();
    history = [];
    messages.replaceChildren();
    addMessage("model", "Assalam-o-Alaikum! Select your subject and chapter, then ask your MDCAT question. I can explain in simple Urdu or English.");
    setStatus("New chat started.");
  });
  refreshChapters();
  addMessage("model", "Assalam-o-Alaikum! Select your subject and chapter, then ask your MDCAT question. I can explain in simple Urdu or English.");
})();
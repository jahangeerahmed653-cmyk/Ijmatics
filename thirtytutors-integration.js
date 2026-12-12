/* Ijmatics free MDCAT AI tutor — staging only.
   Uses the authenticated student's Firebase session and the staging Cloudflare Worker.
   No permanent API keys are stored in browser code; optional chats and study data remain on this device. */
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
    '<div class="notice">Free AI study tutor for MDCAT practice. Text and Live audio are processed by Google Gemini; free-tier data-use terms apply, and submitted content may be used to improve Google products. Do not share private personal information. Gemini quotas may apply. Browser voice and animated avatar are supported where available. Chat saving is optional and stays on this device.</div>',
    '<style>',
    '#ijm-tutor-card{max-width:850px;padding:0;overflow:hidden}',
    '#ijm-avatar-panel{max-width:850px;margin:12px 0;padding:14px;display:flex;align-items:center;gap:14px}',
    '#ijm-avatar{width:92px;height:92px;flex:0 0 92px;border-radius:50%;background:radial-gradient(circle at 32% 24%,#d9fffb 0%,#45bcb7 34%,#087b83 76%);position:relative;box-shadow:inset -7px -8px 14px #004e5550,0 7px 18px #007b8333;display:grid;place-items:center;perspective:180px;transform-style:preserve-3d}',
    '#ijm-avatar-face{width:60px;height:52px;border-radius:46% 46% 43% 43%;background:linear-gradient(145deg,#ffffff 0%,#f0ffff 55%,#cce9e8 100%);position:relative;box-shadow:inset -4px -5px 8px #9dc9c955,0 5px 9px #004f5550;transform:translateZ(9px) rotateX(-5deg)}',
    '#ijm-avatar:before{content:"";position:absolute;bottom:-12px;left:15px;width:62px;height:34px;border-radius:30px 30px 15px 15px;background:linear-gradient(145deg,#e9ffff 0%,#39a9a7 45%,#075e67 100%);box-shadow:inset -5px -6px 9px #004f5555,0 4px 8px #004f5530;z-index:-1}',
    '#ijm-avatar:after{content:"";position:absolute;top:8px;left:13px;width:27px;height:12px;border-radius:50%;background:#ffffff70;transform:rotate(-32deg);filter:blur(1px);pointer-events:none}',
    '#ijm-avatar-eyes:before{content:"";position:absolute;left:-1px;top:-6px;width:9px;height:2px;border-radius:3px;background:#174b50;box-shadow:25px 0 #174b50}',
    '#ijm-avatar-face:before,#ijm-avatar-face:after{content:"";position:absolute;top:17px;width:9px;height:19px;border-radius:8px;background:linear-gradient(90deg,#d7eeee,#ffffff);box-shadow:0 2px 3px #004f5530}',
    '#ijm-avatar-face:before{left:-5px} #ijm-avatar-face:after{right:-5px}',
    '#ijm-avatar-eyes{position:absolute;top:17px;left:13px;width:7px;height:7px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffffff 0 1px,#174b50 2px);box-shadow:25px 0 #174b50;animation:ijmBlink 5s infinite}',
    '@keyframes ijmBlink{0%,46%,50%,100%{transform:scaleY(1)}48%{transform:scaleY(.12)}}',
    '#ijm-avatar-mouth{position:absolute;left:23px;top:31px;width:12px;height:4px;border-radius:0 0 10px 10px;background:#087b83;transform-origin:center center;transform:scaleY(var(--ijm-mouth-open,1))}',
    '#ijm-avatar.speaking #ijm-avatar-mouth{animation:ijmLip .22s ease-in-out infinite alternate} #ijm-avatar.speaking #ijm-avatar-face{animation:ijmBob .45s ease-in-out infinite alternate}',
    '@keyframes ijmBob{from{transform:translateZ(9px) rotateX(-5deg) translateY(0)}to{transform:translateZ(9px) rotateX(-5deg) translateY(-2px)}}',
    '#ijm-avatar.listening #ijm-avatar-eyes{transform:scale(1.12)} #ijm-avatar.thinking #ijm-avatar-eyes{transform:translateY(2px) scaleY(.8)} #ijm-avatar.happy #ijm-avatar-mouth{height:8px;border-radius:0 0 12px 12px;background:#087b83}',
    '#ijm-avatar.thinking{animation:ijmThink 1s ease-in-out infinite alternate}',
    '#ijm-avatar.listening{box-shadow:0 0 0 7px #12a89d22,0 4px 16px #007b8326}',
    '@keyframes ijmLip{from{height:3px}to{height:13px}}',
    '@keyframes ijmThink{from{transform:translateY(0)}to{transform:translateY(-3px)}}',
    '#ijm-avatar-copy{font-size:12px;line-height:1.5} #ijm-avatar-state{font-weight:700;color:var(--teal)}',
    '#ijm-quiz-history{font-size:12px;margin-top:10px;line-height:1.6}',
    '#ijm-tutor-controls{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding:16px;border-bottom:1px solid var(--border)}',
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
    '@media(max-width:700px){#ijm-tutor-controls{grid-template-columns:1fr 1fr}} @media(max-width:520px){#ijm-tutor-controls{grid-template-columns:1fr} .ijm-tutor-msg{max-width:98%}}',
    '@media(prefers-reduced-motion:reduce){#ijm-avatar.speaking #ijm-avatar-mouth,#ijm-avatar.thinking,#ijm-avatar.speaking #ijm-avatar-face,#ijm-avatar-eyes{animation:none!important}}',
    '</style>',
    '<div class="card" id="ijm-study-memory" style="max-width:850px;margin:12px 0;padding:14px">',
    ' <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><strong>My study memory & progress</strong><span id="ijm-progress-count" style="font-size:12px;color:var(--muted)">0 chapters revised</span></div>',
    ' <p style="font-size:11px;color:var(--muted);margin:6px 0">Saved on this device only (not synced to the cloud). Add a short note you want the tutor to remember.</p>',
    ' <textarea id="ijm-memory-notes" maxlength="2500" placeholder="Example: I understand AC resonance, but need more practice with impedance…" style="width:100%;min-height:65px;padding:10px;border:1px solid var(--border);border-radius:8px;background:var(--white);color:var(--text);font:inherit"></textarea>',
    ' <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn btn-secondary" id="ijm-memory-save" type="button">Save study memory</button><button class="btn btn-secondary" id="ijm-memory-clear" type="button">Clear memory</button><button class="btn btn-secondary" id="ijm-mark-revised" type="button">Mark chapter revised</button><button class="btn btn-secondary" id="ijm-quiz-start" type="button">Start 5 MCQ practice</button></div>',
    ' <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center"><strong style="font-size:13px">Study time tracker</strong><span id="ijm-study-today" style="font-size:12px;color:var(--muted)">Today: 0 min</span><span id="ijm-study-streak" style="font-size:12px;color:var(--muted)">Streak: 0 days</span><span id="ijm-study-total" style="font-size:12px;color:var(--muted)">Total: 0 min</span></div>',
    '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:7px;align-items:center"><button class="btn btn-secondary" id="ijm-study-start" type="button">Start study session</button><button class="btn btn-secondary" id="ijm-study-stop" type="button" disabled>Finish session</button><span id="ijm-study-clock" aria-live="polite" style="font-size:12px;color:var(--muted)">No active session</span></div>',
    ' <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn btn-secondary" id="ijm-notes-export" type="button">Export study report (Word)</button><button class="btn btn-secondary" id="ijm-data-backup" type="button">Backup my tutor data</button><button class="btn btn-secondary" id="ijm-data-restore" type="button">Restore backup</button><input id="ijm-backup-file" type="file" accept="application/json,.json" hidden></div>',
    ' <div style="margin-top:8px"><button class="btn btn-secondary" id="ijm-data-clear" type="button">Clear all tutor data on this device</button></div>',
    ' <div id="ijm-memory-status" aria-live="polite" style="font-size:11px;color:var(--muted);margin-top:7px"></div>',
    '</div>',
    '<div class="card" id="ijm-quiz-panel" style="max-width:850px;margin:12px 0;padding:14px">',
    ' <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><strong>Interactive MDCAT Quiz</strong><span id="ijm-quiz-progress" style="font-size:12px;color:var(--muted)">Not started</span></div>',
    ' <div id="ijm-quiz-content" style="margin-top:10px"><p style="font-size:12px;color:var(--muted)">Generate five new MCQs for your selected subject and chapter. Your score is saved only on this device.</p><button class="btn" id="ijm-quiz-generate" type="button">Generate 5 MCQs</button></div>',
    '<div id="ijm-quiz-history" aria-live="polite"></div>',
    '</div>',
    '<div class="card" id="ijm-avatar-panel" aria-label="Animated AI tutor avatar">',
    ' <div id="ijm-avatar" class="idle" role="img" aria-label="Animated Ijmatics tutor avatar"><div id="ijm-avatar-face"><span id="ijm-avatar-eyes"></span><span id="ijm-avatar-mouth"></span></div></div>',
    ' <div id="ijm-avatar-copy"><div id="ijm-avatar-state" aria-live="polite">Tutor is ready</div><div id="ijm-avatar-hint">Ask a question or tap the microphone. The avatar animates while listening, thinking and speaking.</div></div>',
    '</div>',
    '<div class="card" id="ijm-tutor-card">',
    ' <div id="ijm-tutor-controls">',
    '  <div><label for="ijm-tutor-subject">Subject</label><select id="ijm-tutor-subject"><option>Physics</option><option>Chemistry</option><option>Biology</option><option>Logical Reasoning</option></select></div>',
    '  <div><label for="ijm-tutor-chapter">Chapter</label><select id="ijm-tutor-chapter"><option value="">General / choose chapter</option></select></div>',
    '  <div><label for="ijm-tutor-level">Learning level</label><select id="ijm-tutor-level"><option value="Class XII + MDCAT">Class XII + MDCAT</option><option value="Basic concept">Basic concept</option><option value="MDCAT challenge">MDCAT challenge</option></select></div>',
    '  <div><label for="ijm-tutor-mode">Learning mode</label><select id="ijm-tutor-mode"><option value="Explain concept">Explain concept</option><option value="Worked example">Worked example</option><option value="Oral MCQ practice">Oral MCQ practice</option><option value="Quick revision">Quick revision</option></select></div>',
    ' </div>',
    ' <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 14px 0"><label for="ijm-chat-history" style="font-size:12px">Saved chats</label><select id="ijm-chat-history" style="max-width:100%;padding:7px;border:1px solid var(--border);border-radius:8px;background:var(--white);color:var(--text)"><option value="">Current conversation</option></select><label style="font-size:11px;display:flex;align-items:center;gap:5px"><input id="ijm-chat-save-toggle" type="checkbox"> Save chats on this device</label><button class="btn btn-secondary" id="ijm-chat-clear-saved" type="button">Clear saved chats</button></div>',
    ' <div id="ijm-tutor-messages" role="log" aria-live="polite"></div>',
    ' <form id="ijm-tutor-compose">',
    '  <label for="ijm-tutor-input" style="display:block;font-size:12px;font-weight:600;margin-bottom:6px">Your question</label>',
    '  <textarea id="ijm-tutor-input" maxlength="4000" placeholder="Example: Explain capacitive reactance in easy Urdu with one example…"></textarea>',
    '  <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px"><label for="ijm-voice-language">Voice language</label><select id="ijm-voice-language"><option value="ur-PK">Urdu</option><option value="en-US">English</option><option value="sd-PK">Sindhi (if supported)</option></select><label for="ijm-live-voice">Live tutor voice</label><select id="ijm-live-voice"><option>Aoede</option><option>Charon</option><option>Fenrir</option><option>Kore</option><option>Leda</option><option>Orus</option><option>Puck</option><option>Zephyr</option></select></div>',
'  <div id="ijm-tutor-actions"><button class="btn" id="ijm-tutor-send" type="submit">Ask tutor</button><button class="btn btn-secondary" id="ijm-tutor-mic" type="button">Speak question</button><button class="btn btn-secondary" id="ijm-tutor-stop-mic" type="button" disabled>Stop mic</button><button class="btn btn-secondary" id="ijm-tutor-stop-speech" type="button">Stop voice</button><button class="btn" id="ijm-live-start" type="button">Start Live voice</button><button class="btn btn-secondary" id="ijm-live-stop" type="button" disabled>Stop Live voice</button><button class="btn btn-secondary" id="ijm-live-mute" type="button" disabled>Mute mic</button><button class="btn btn-secondary" id="ijm-tutor-reset" type="button">New chat</button><span id="ijm-tutor-status" aria-live="polite">Ready.</span></div>',
'  <p style="font-size:11px;color:var(--muted);margin:8px 0 0">Microphone starts only after you tap Speak question or Start live voice. Live audio is streamed to Google Gemini; browser speech services may process fallback speech outside Ijmatics. Available Live voices depend on the provider model. You can mute or stop the microphone.</p>',
    '<label style="display:flex;gap:7px;align-items:flex-start;font-size:11px;margin-top:8px"><input id="ijm-live-consent" type="checkbox" style="margin-top:2px"> I understand Live voice sends my microphone audio to Google Gemini for processing.</label>',
    '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px"><button class="btn btn-secondary" id="ijm-device-check" type="button">Check this device</button><span id="ijm-device-report" aria-live="polite" style="font-size:11px;color:var(--muted)">Device compatibility check runs locally and does not start the microphone.</span></div>',
    ' </form>',
    '</div>'
  ].join("");

  const subject = document.getElementById("ijm-tutor-subject");
  const chapter = document.getElementById("ijm-tutor-chapter");
  const level = document.getElementById("ijm-tutor-level");
  const learningMode = document.getElementById("ijm-tutor-mode");
  const messages = document.getElementById("ijm-tutor-messages");
  const form = document.getElementById("ijm-tutor-compose");
  const input = document.getElementById("ijm-tutor-input");
  const sendButton = document.getElementById("ijm-tutor-send");
  const status = document.getElementById("ijm-tutor-status");
  const resetButton = document.getElementById("ijm-tutor-reset");
  let history = [];
  let busy = false;
  let currentChatId = "chat-" + Date.now();
  const chatHistorySelect = document.getElementById("ijm-chat-history");
  const chatSaveToggle = document.getElementById("ijm-chat-save-toggle");
  function chatsKey(){ return "ijmTutorChats_v1_"+currentUid(); }
  function readChats(){ const rows=readLocal(chatsKey(),[]); return Array.isArray(rows)?rows.filter(x=>x&&typeof x.id==="string"&&Array.isArray(x.history)):[]; }
  function renderSavedChats(){
    const rows=readChats(), selected=currentChatId;
    chatHistorySelect.replaceChildren();
    const current=document.createElement("option"); current.value=""; current.textContent="Current conversation"; chatHistorySelect.appendChild(current);
    rows.forEach(row=>{const option=document.createElement("option");option.value=row.id;option.textContent=(row.title||"Saved chat").slice(0,55);chatHistorySelect.appendChild(option);});
    chatHistorySelect.value=rows.some(x=>x.id===selected)?selected:"";
  }
  function saveCurrentChat(){
    if(!chatSaveToggle.checked||currentUid()==="guest")return;
    const userMessages=history.filter(x=>x.role==="user");
    if(!userMessages.length)return;
    const rows=readChats();
    const row={id:currentChatId,title:String(userMessages[0].text||"New conversation").slice(0,55),updatedAt:new Date().toISOString(),history:history.slice(-30).map(x=>({role:x.role,text:String(x.text||"").slice(0,4000)}))};
    const index=rows.findIndex(x=>x.id===currentChatId);
    if(index>=0)rows[index]=row;else rows.unshift(row);
    try{localStorage.setItem(chatsKey(),JSON.stringify(rows.slice(0,20)));renderSavedChats();}catch(_){setStatus("Chat could not be saved. Browser storage may be full.",true);}
  }
  function loadSavedChat(id){
    const row=readChats().find(x=>x.id===id); if(!row)return;
    currentChatId=row.id; history=row.history.slice(-30); messages.replaceChildren();
    history.forEach(item=>addMessage(item.role,item.text));
    renderSavedChats(); setStatus("Saved conversation opened.");
  }
  function startNewChat(){
    if(busy)return;
    stopSpeaking(); if(recognition)recognition.abort();
    history=[]; currentChatId="chat-"+Date.now()+"-"+Math.random().toString(36).slice(2,7);
    messages.replaceChildren();
    addMessage("model","Assalam-o-Alaikum! Select your subject and chapter, then ask your MDCAT question. I can explain in simple Urdu or English.");
    renderSavedChats(); setStatus("New chat started.");
  }
  chatSaveToggle.checked=readLocal("ijmTutorSaveChats_v1_"+currentUid(),false)===true;
  chatSaveToggle.addEventListener("change",()=>{
    try{localStorage.setItem("ijmTutorSaveChats_v1_"+currentUid(),JSON.stringify(chatSaveToggle.checked));}catch(_){}
    if(chatSaveToggle.checked){saveCurrentChat();setStatus("Device chat saving enabled.");}
    else setStatus("Device chat saving disabled. Existing saved chats remain until cleared.");
  });
  chatHistorySelect.addEventListener("change",()=>{if(chatHistorySelect.value)loadSavedChat(chatHistorySelect.value);});
  document.getElementById("ijm-chat-clear-saved").addEventListener("click",()=>{if(!window.confirm("Delete all saved tutor chats from this device?"))return;try{localStorage.removeItem(chatsKey());renderSavedChats();setStatus("Saved chats deleted from this device.");}catch(_){setStatus("Could not delete saved chats.",true);}});
  renderSavedChats();
  const memoryBox = document.getElementById("ijm-memory-notes");
  const memoryStatus = document.getElementById("ijm-memory-status");
  const progressCount = document.getElementById("ijm-progress-count");
  function currentUid(){ const u=typeof signedInUser!=="undefined"?signedInUser:null; return u&&u.uid?String(u.uid):"guest"; }
  function memoryKey(){ return "ijmTutorStudyMemory_v1_"+currentUid(); }
  function progressKey(){ return "ijmTutorProgress_v1_"+currentUid(); }
  function studySessionsKey(){ return "ijmTutorStudySessions_v1_"+currentUid(); }
  function readLocal(key,fallback){ try { const value=JSON.parse(localStorage.getItem(key)||"null"); return value===null?fallback:value; } catch(_){ return fallback; } }
  function loadStudyData(){ memoryBox.value=String(readLocal(memoryKey(),"")||""); const items=readLocal(progressKey(),[]); progressCount.textContent=(Array.isArray(items)?items.length:0)+" chapters revised"; }
  const studyStartButton=document.getElementById("ijm-study-start"),studyStopButton=document.getElementById("ijm-study-stop"),studyClock=document.getElementById("ijm-study-clock");
  const studyToday=document.getElementById("ijm-study-today"),studyStreak=document.getElementById("ijm-study-streak"),studyTotal=document.getElementById("ijm-study-total");
  let studyStartedAt=0,studyTicker=null,studyAccumulated=0;
  function studyRows(){const rows=readLocal(studySessionsKey(),[]);return Array.isArray(rows)?rows.filter(x=>x&&typeof x.day==="string"&&Number.isFinite(Number(x.minutes))):[];}
  function saveStudyChunk(milliseconds){const minutes=Math.round(Math.max(0,milliseconds)/60000*100)/100;if(minutes<=0)return;const rows=studyRows();rows.push({day:dayKey(new Date()),minutes,subject:subject.value||"General",chapter:chapter.value||"General",savedAt:new Date().toISOString()});try{localStorage.setItem(studySessionsKey(),JSON.stringify(rows.slice(-500)));memoryStatus.textContent="Study time saved on this device.";}catch(_){memoryStatus.textContent="Could not save study time.";}}
  function dayKey(date){return date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");}
  function renderStudyStats(){
    const rows=studyRows(),today=dayKey(new Date()),todayMinutes=rows.filter(x=>x.day===today).reduce((n,x)=>n+Number(x.minutes),0);
    const byDay={};rows.forEach(x=>byDay[x.day]=(byDay[x.day]||0)+Number(x.minutes));
    let streak=0,d=new Date();if(!byDay[dayKey(d)])d.setDate(d.getDate()-1);
    while(byDay[dayKey(d)]>0&&streak<365){streak++;d.setDate(d.getDate()-1);}
    const total=rows.reduce((n,x)=>n+Number(x.minutes),0);
    studyToday.textContent="Today: "+Math.round(todayMinutes+(studyStartedAt?studyAccumulated/60000:0))+" min";
    studyStreak.textContent="Streak: "+streak+" day"+(streak===1?"":"s");
    studyTotal.textContent="Total: "+Math.round(total+(studyStartedAt?studyAccumulated/60000:0))+" min";
  }
  function updateStudyClock(){
    const elapsed=studyAccumulated+(studyStartedAt?Date.now()-studyStartedAt:0),seconds=Math.max(0,Math.floor(elapsed/1000));
    studyClock.textContent=(studyStartedAt?"Session running · ":"Paused · ")+String(Math.floor(seconds/3600)).padStart(2,"0")+":"+String(Math.floor(seconds%3600/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0");
    renderStudyStats();
  }
  function startStudyTicker(){if(!studyTicker)studyTicker=setInterval(updateStudyClock,1000);}
  function stopStudyTicker(){if(studyTicker){clearInterval(studyTicker);studyTicker=null;}}
  studyStartButton.addEventListener("click",()=>{
    if(currentUid()==="guest"){memoryStatus.textContent="Sign in to track study time on this device.";return;}
    if(studyStartedAt)return;
    studyStartedAt=Date.now();studyStartButton.disabled=true;studyStopButton.disabled=false;startStudyTicker();updateStudyClock();
  });
  studyStopButton.addEventListener("click",()=>{
    if(!studyStartedAt)return;
    studyAccumulated+=Date.now()-studyStartedAt;studyStartedAt=0;stopStudyTicker();
    saveStudyChunk(studyAccumulated);
    studyAccumulated=0;studyStartButton.disabled=false;studyStopButton.disabled=true;studyClock.textContent="No active session";renderStudyStats();
  });
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&studyStartedAt){studyAccumulated+=Date.now()-studyStartedAt;studyStartedAt=0;stopStudyTicker();saveStudyChunk(studyAccumulated);studyAccumulated=0;studyStartButton.disabled=false;studyStopButton.disabled=true;studyClock.textContent="Session paused while page was hidden. Tap Start to resume.";renderStudyStats();}});
  window.addEventListener("pagehide",()=>{if(studyStartedAt){studyAccumulated+=Date.now()-studyStartedAt;studyStartedAt=0;stopStudyTicker();saveStudyChunk(studyAccumulated);studyAccumulated=0;}});
  renderStudyStats();

  document.getElementById("ijm-memory-save").addEventListener("click",()=>{ if(currentUid()==="guest"){memoryStatus.textContent="Sign in to save your study memory on this device.";return;} try{localStorage.setItem(memoryKey(),memoryBox.value.trim().slice(0,2500));memoryStatus.textContent="Study memory saved on this device."; }catch(_){memoryStatus.textContent="Could not save. Check browser storage settings.";}});
  document.getElementById("ijm-memory-clear").addEventListener("click",()=>{ try{localStorage.removeItem(memoryKey());memoryBox.value="";memoryStatus.textContent="Study memory cleared from this device."; }catch(_){memoryStatus.textContent="Could not clear browser storage.";}});
  document.getElementById("ijm-mark-revised").addEventListener("click",()=>{ if(currentUid()==="guest"){memoryStatus.textContent="Sign in to track your progress.";return;} if(!chapter.value){memoryStatus.textContent="Select a chapter first.";return;} const items=readLocal(progressKey(),[]); const key=subject.value+"|"+chapter.value; if(!items.includes(key))items.push(key); try{localStorage.setItem(progressKey(),JSON.stringify(items));progressCount.textContent=items.length+" chapters revised";memoryStatus.textContent="Marked "+chapter.value+" as revised."; }catch(_){memoryStatus.textContent="Could not update progress.";}});
  document.getElementById("ijm-quiz-start").addEventListener("click",()=>{ document.getElementById("ijm-quiz-panel").scrollIntoView({behavior:"smooth",block:"center"}); generateQuiz(); });
  document.getElementById("ijm-notes-export").addEventListener("click",()=>{
    const notes=memoryBox.value.trim(),revised=readLocal(progressKey(),[]),results=readLocal(quizResultsKey(),[]),sessions=studyRows();
    if(!notes&&!revised.length&&!results.length&&!sessions.length){memoryStatus.textContent="There is no study data to export yet.";return;}
    const esc=value=>String(value==null?"":value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
    const list=items=>items.length?items.map(x=>"<li>"+esc(x)+"</li>").join(""):"<li>None recorded</li>";
    const quizRows=results.slice(0,30).map(x=>"<tr><td>"+esc(x.subject)+"</td><td>"+esc(x.chapter)+"</td><td>"+esc(x.score)+" / "+esc(x.total)+"</td><td>"+esc(x.date||x.savedAt||"")+"</td></tr>").join("");
    const sessionRows=sessions.slice(-100).reverse().map(x=>"<tr><td>"+esc(x.day)+"</td><td>"+esc(x.subject)+"</td><td>"+esc(x.chapter)+"</td><td>"+esc(x.minutes)+"</td></tr>").join("");
    const doc="<!doctype html><html><head><meta charset='utf-8'><title>Ijmatics Study Report</title><style>body{font-family:Arial,sans-serif;color:#233;margin:32px}h1,h2{color:#087b83}table{border-collapse:collapse;width:100%;margin:12px 0}td,th{border:1px solid #bbb;padding:7px;text-align:left}pre{white-space:pre-wrap;font-family:Arial,sans-serif}</style></head><body><h1>Ijmatics Study Report</h1><p>Exported: "+esc(new Date().toLocaleString())+"</p><h2>Study Notes</h2><pre>"+esc(notes||"No notes saved.")+"</pre><h2>Chapters Revised</h2><ul>"+list(revised)+"</ul><h2>Quiz Results</h2><table><tr><th>Subject</th><th>Chapter</th><th>Score</th><th>Date</th></tr>"+(quizRows||"<tr><td colspan='4'>No quiz results</td></tr>")+"</table><h2>Study Sessions</h2><table><tr><th>Date</th><th>Subject</th><th>Chapter</th><th>Minutes</th></tr>"+(sessionRows||"<tr><td colspan='4'>No study sessions</td></tr>")+"</table></body></html>";
    const blob=new Blob(["\ufeff",doc],{type:"application/msword;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="ijmatics-study-report.doc";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);memoryStatus.textContent="Word-compatible study report prepared.";
  });
  document.getElementById("ijm-data-backup").addEventListener("click",()=>{
    if(currentUid()==="guest"){memoryStatus.textContent="Sign in before backing up tutor data.";return;}
    const data={app:"Ijmatics MDCAT AI Tutor",version:1,uid:currentUid(),createdAt:new Date().toISOString(),memory:readLocal(memoryKey(),""),progress:readLocal(progressKey(),[]),quizResults:readLocal("ijmTutorQuizResults_v1_"+currentUid(),[]),studySessions:studyRows(),chats:readChats()} ;
    const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"}); const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download="ijmatics-tutor-backup.json"; a.click(); URL.revokeObjectURL(url); memoryStatus.textContent="Backup file prepared. Keep it private."; });
  document.getElementById("ijm-data-clear").addEventListener("click",()=>{
    if(busy){memoryStatus.textContent="Wait for the tutor response to finish before clearing data.";return;}
    if(!window.confirm("Clear study memory, chapter progress, study sessions, quiz results and saved chats from this device?"))return;
    if(studyStartedAt){studyAccumulated=0;studyStartedAt=0;stopStudyTicker();studyStartButton.disabled=false;studyStopButton.disabled=true;studyClock.textContent="No active session";}else{studyAccumulated=0;stopStudyTicker();}
    if(liveStarting||liveSocket)stopLive();stopSpeaking();activeQuiz=null;quizProgress.textContent="Not started";quizContent.replaceChildren();
    try{
      localStorage.removeItem(memoryKey());localStorage.removeItem(progressKey());localStorage.removeItem(quizResultsKey());localStorage.removeItem(chatsKey());localStorage.removeItem(studySessionsKey());localStorage.removeItem("ijmTutorSaveChats_v1_"+currentUid());
      memoryBox.value="";chatSaveToggle.checked=false;history=[];currentChatId="chat-"+Date.now();progressCount.textContent="0 chapters revised";renderStudyStats();renderQuizHistory();renderSavedChats();messages.replaceChildren();addMessage("model","Your local tutor data was cleared. Start a new study session whenever you are ready.");memoryStatus.textContent="All local tutor data cleared from this device.";
    }catch(_){memoryStatus.textContent="Could not clear all local data.";}
  });
  const backupInput=document.getElementById("ijm-backup-file");
  document.getElementById("ijm-data-restore").addEventListener("click",()=>backupInput.click());
  backupInput.addEventListener("change",async()=>{
    const file=backupInput.files&&backupInput.files[0]; if(!file)return;
    try{ if(file.size>4000000)throw new Error("Backup file is too large."); const data=JSON.parse(await file.text());
      if(!data||data.app!=="Ijmatics MDCAT AI Tutor"||data.version!==1||data.uid!==currentUid())throw new Error("This backup does not belong to the signed-in account or is not supported.");
      if(typeof data.memory!=="string"||!Array.isArray(data.progress)||!Array.isArray(data.quizResults)||!Array.isArray(data.studySessions||[]))throw new Error("Backup structure is invalid.");
      localStorage.setItem(memoryKey(),data.memory.slice(0,2500)); localStorage.setItem(progressKey(),JSON.stringify(data.progress.filter(x=>typeof x==="string").slice(0,200)));
      localStorage.setItem("ijmTutorQuizResults_v1_"+currentUid(),JSON.stringify(data.quizResults.filter(x=>x&&typeof x==="object"&&Number.isFinite(Number(x.score))&&Number.isFinite(Number(x.total))).slice(0,30)));
      localStorage.setItem(studySessionsKey(),JSON.stringify((data.studySessions||[]).filter(x=>x&&typeof x.day==="string"&&Number.isFinite(Number(x.minutes))).slice(-500)));renderStudyStats();
      const restoredChats=(Array.isArray(data.chats)?data.chats:[]).filter(x=>x&&typeof x.id==="string"&&Array.isArray(x.history)).slice(0,20).map(x=>({id:x.id.slice(0,80),title:String(x.title||"Saved chat").slice(0,55),updatedAt:String(x.updatedAt||""),history:x.history.filter(h=>h&&["user","model"].includes(h.role)&&typeof h.text==="string").slice(-30).map(h=>({role:h.role,text:h.text.slice(0,4000)}))}));
      localStorage.setItem(chatsKey(),JSON.stringify(restoredChats));
      loadStudyData(); renderQuizHistory(); renderSavedChats(); memoryStatus.textContent="Backup restored on this device."; 
    }catch(e){memoryStatus.textContent="Restore failed: "+(e.message||"Invalid backup.");}finally{backupInput.value="";}
  });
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
  const avatar=document.getElementById("ijm-avatar");
  const avatarState=document.getElementById("ijm-avatar-state");
  const avatarHint=document.getElementById("ijm-avatar-hint");
  function setAvatarState(state){
    avatar.classList.remove("idle","listening","thinking","speaking","happy"); avatar.classList.add(state);
    const labels={idle:["Tutor is ready","Ask a question or tap the microphone."],listening:["Listening…","Speak clearly; your transcript will appear for review."],thinking:["Thinking…","Preparing an explanation for your question."],speaking:["Speaking…","The animated mouth follows speech activity."],happy:["Great work!","That answer was correct. Keep learning at your own pace."]};
    const item=labels[state]||labels.idle; avatarState.textContent=item[0]; avatarHint.textContent=item[1];
    if(state!=="speaking")avatar.style.setProperty("--ijm-mouth-open","1");
  }
  function setStatus(text, error) {
    status.textContent = text;
    status.style.color = error ? "#b42318" : "var(--muted)";
  }
  async function sendQuestion(event) {
    if (event) event.preventDefault();
    if (busy) return;
    if (liveStarting) { setStatus("Live voice is connecting. Please wait.",true); return; }
    const question = input.value.trim();
    if (liveSocket) {
      if(liveSocket.readyState!==WebSocket.OPEN){setStatus("Live connection is not ready. Please wait.",true);return;}
      if(!question)return;
      input.value="";addMessage("user",question);history.push({role:"user",text:question});history=history.slice(-30);saveCurrentChat();
      liveSocket.send(JSON.stringify({realtimeInput:{text:question}}));setStatus("Text sent to the Live tutor.");return;
    }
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
    const savedMemory = currentUid()==="guest" ? "" : String(readLocal(memoryKey(),"")||"").trim();
    const memoryContext = savedMemory ? [{role:"user",text:"Student saved study memory (use only if relevant): "+savedMemory}] : [];
    const previousHistory = memoryContext.length ? memoryContext.concat(history.slice(-7)) : history.slice(-8);
    input.value = "";
    addMessage("user", question);
    history.push({ role: "user", text: question });
    busy = true;
    sendButton.disabled = true;
    setStatus("Tutor is thinking…");
    setAvatarState("thinking");
    try {
      const token = await user.getIdToken();
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
        body: JSON.stringify({
          message: question,
          subject: subject.value,
          chapter: chapter.value,
          level: level.value,
          mode: learningMode.value,
          history: previousHistory.map(item=>({role:item.role,text:String(item.text||"").slice(0,1200)}))
        }),
        credentials: "omit"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || ("Tutor request failed (" + response.status + ")."));
      const reply = String(data.reply || "").trim();
      if (!reply) throw new Error("Tutor returned an empty response. Please try again.");
      addMessage("model", reply);
      history.push({ role: "model", text: reply });
      history = history.slice(-30);
      saveCurrentChat();
      setStatus("Ready.");
      speakReply();
    } catch (error) {
      addMessage("model", "Could not get an answer: " + (error.message || "Please try again."));
      setStatus("Request failed.", true);
      setAvatarState("idle");
    } finally {
      busy = false;
      sendButton.disabled = false;
      if (!("speechSynthesis" in window) || !window.speechSynthesis.speaking) setAvatarState("idle");
      input.focus();
    }
  }


  const quizContent = document.getElementById("ijm-quiz-content");
  const quizProgress = document.getElementById("ijm-quiz-progress");
  const quizGenerate = document.getElementById("ijm-quiz-generate");
  let activeQuiz = null;
  function quizResultsKey(){ return "ijmTutorQuizResults_v1_"+currentUid(); }
  const quizHistoryBox=document.getElementById("ijm-quiz-history");
  function renderQuizHistory(){
    if(currentUid()==="guest"){quizHistoryBox.textContent="Sign in to keep a local history of your practice scores.";return;}
    const rows=readLocal(quizResultsKey(),[]); quizHistoryBox.replaceChildren();
    const heading=document.createElement("strong"); heading.textContent="Your practice stats"; quizHistoryBox.appendChild(heading);
    if(!Array.isArray(rows)||!rows.length){const empty=document.createElement("p");empty.textContent="No completed quizzes yet.";quizHistoryBox.appendChild(empty);return;}
    const attempts=rows.length, total=rows.reduce((sum,x)=>sum+(Number(x.total)||0),0), earned=rows.reduce((sum,x)=>sum+(Number(x.score)||0),0);
    const summary=document.createElement("p"); summary.style.cssText="margin:5px 0 9px;color:var(--muted)"; summary.textContent=attempts+" quizzes · "+(total?Math.round(earned/total*100):0)+"% overall accuracy · "+earned+"/"+total+" correct"; quizHistoryBox.appendChild(summary);
    const missed={};rows.forEach(row=>(Array.isArray(row.answers)?row.answers:[]).forEach(answer=>{if(answer&&!answer.correct){const topic=String(answer.topic||row.chapter||"General");missed[topic]=(missed[topic]||0)+1;}}));
    const weak=Object.entries(missed).sort((a,b)=>b[1]-a[1]).slice(0,3);
    if(weak.length){const weakLine=document.createElement("p");weakLine.style.cssText="margin:0 0 9px;color:var(--muted)";weakLine.textContent="Topics to revisit: "+weak.map(x=>x[0]+" ("+x[1]+" wrong)").join(", ");quizHistoryBox.appendChild(weakLine);}
    const chapterStats={};
    rows.forEach(row=>{
      const key=(row.subject||"Subject")+" / "+(row.chapter||"General");
      if(!chapterStats[key])chapterStats[key]={score:0,total:0,attempts:0};
      chapterStats[key].score+=Number(row.score)||0;chapterStats[key].total+=Number(row.total)||0;chapterStats[key].attempts++;
    });
    const chapterHeading=document.createElement("strong");chapterHeading.textContent="Chapter mastery";quizHistoryBox.appendChild(chapterHeading);
    Object.entries(chapterStats).slice(0,6).forEach(([name,stat])=>{
      const accuracy=stat.total?Math.round(stat.score/stat.total*100):0;
      const status=stat.attempts>=3&&accuracy>=80?"Strong":accuracy<60?"Revise":"Building";
      const line=document.createElement("div");line.style.cssText="padding:4px 0;color:var(--muted)";
      line.textContent=name+" · "+accuracy+"% · "+status+" · "+stat.attempts+" attempt(s)";
      quizHistoryBox.appendChild(line);
    });
    const recentTitle=document.createElement("strong"); recentTitle.textContent="Recent attempts"; quizHistoryBox.appendChild(recentTitle);
    rows.slice(0,10).forEach(row=>{
      const line=document.createElement("div");line.style.cssText="display:flex;gap:8px;justify-content:space-between;align-items:center;flex-wrap:wrap;padding:7px 0;border-bottom:1px solid var(--border)";
      const when=new Date(row.date),label=document.createElement("span");
      label.textContent=(row.subject||"Subject")+" · "+(row.chapter||"General")+" — "+row.score+"/"+row.total+" ("+row.percentage+"%) · "+(isNaN(when.getTime())?"":when.toLocaleDateString());
      line.appendChild(label);
      if(Array.isArray(row.answers)&&row.answers.length){
        const review=document.createElement("button");review.className="btn btn-secondary";review.type="button";review.textContent="Review";
        review.addEventListener("click",()=>{
          const old=line.nextElementSibling;if(old&&old.classList.contains("ijm-quiz-review")){old.remove();review.textContent="Review";return;}
          const panel=document.createElement("div");panel.className="ijm-quiz-review";panel.style.cssText="padding:8px 10px;margin:5px 0 10px;background:var(--bg);border-radius:8px;font-size:12px";
          row.answers.forEach((answer,index)=>{
            const item=document.createElement("p");item.style.margin="7px 0";
            const chosen=Array.isArray(answer.options)?answer.options[answer.chosen]:"";
            const correct=Array.isArray(answer.options)?answer.options[answer.correctAnswer]:"";
            item.textContent=(index+1)+". "+answer.question+" — Topic: "+(answer.topic||"General")+". Your answer: "+chosen+". Correct: "+correct+". "+(answer.explanation||"");
            panel.appendChild(item);
          });
          line.after(panel);review.textContent="Hide review";
        });
        line.appendChild(review);
      }
      quizHistoryBox.appendChild(line);
    });
  }
  function saveQuizResult(result){
    if(currentUid()==="guest") return;
    const list=readLocal(quizResultsKey(),[]);
    list.unshift(result);
    try{localStorage.setItem(quizResultsKey(),JSON.stringify(list.slice(0,30)));}catch(_){}
  }
  function parseQuiz(text){
    let s=String(text||"").trim().replace(/^\`\`\`(?:json)?\s*/i,"").replace(/\s*\`\`\`$/,"");
    const start=s.indexOf("{"), end=s.lastIndexOf("}");
    if(start<0||end<=start) throw new Error("AI response was not valid quiz JSON. Please try again.");
    const obj=JSON.parse(s.slice(start,end+1));
    const qs=Array.isArray(obj.questions)?obj.questions:[];
    if(qs.length!==5) throw new Error("AI did not return exactly five questions. Please generate again.");
    return qs.map((q,i)=>{
      const options=Array.isArray(q.options)?q.options.map(x=>String(x)):[];
      const rawAnswer=String(q.answer).trim().toUpperCase();
      const answer=/^[A-D]$/.test(rawAnswer)?"ABCD".indexOf(rawAnswer):Number(rawAnswer);
      if(!q.question||options.length!==4||!Number.isInteger(answer)||answer<0||answer>3) throw new Error("Question "+(i+1)+" has an invalid format. Please generate again.");
      return {question:String(q.question),options,answer,topic:String(q.topic||chapter.value||"General"),difficulty:String(q.difficulty||level.value),explanation:String(q.explanation||"")};
    });
  }
  function renderQuizQuestion(){
    const q=activeQuiz.questions[activeQuiz.index];
    setAvatarState("idle");
    quizProgress.textContent="Question "+(activeQuiz.index+1)+" of "+activeQuiz.questions.length+" · Score "+activeQuiz.score;
    quizContent.innerHTML="";
    const heading=document.createElement("p"); heading.style.fontWeight="700"; heading.textContent=(activeQuiz.index+1)+". "+q.question; quizContent.appendChild(heading);
    q.options.forEach((option,i)=>{
      const label=document.createElement("label");
      label.style.cssText="display:flex;gap:9px;align-items:flex-start;padding:10px;margin:7px 0;border:1px solid var(--border);border-radius:9px;cursor:pointer";
      const radio=document.createElement("input"); radio.type="radio"; radio.name="ijm-quiz-answer"; radio.value=String(i); radio.style.marginTop="4px";
      const span=document.createElement("span"); span.textContent=String.fromCharCode(65+i)+") "+option;
      label.append(radio,span); quizContent.appendChild(label);
    });
    const next=document.createElement("button"); next.className="btn"; next.type="button"; next.textContent="Submit answer";
    next.addEventListener("click",()=>{
      const selected=quizContent.querySelector('input[name="ijm-quiz-answer"]:checked');
      if(!selected){quizProgress.textContent="Choose an option first.";return;}
      const chosen=Number(selected.value), correct=chosen===q.answer;
      if(correct) activeQuiz.score++;
      setAvatarState(correct?"happy":"thinking");
      activeQuiz.answers.push({question:q.question,options:q.options,chosen,correctAnswer:q.answer,correct,topic:q.topic,difficulty:q.difficulty,explanation:q.explanation});
      const feedback=document.createElement("div"); feedback.style.cssText="padding:10px;margin-top:10px;border-radius:8px;background:var(--bg)";
      feedback.textContent=(correct?"Correct! ":"Not quite. Correct answer: "+String.fromCharCode(65+q.answer)+". ")+(q.explanation||"");
      quizContent.appendChild(feedback);
      next.disabled=true;
      const proceed=document.createElement("button"); proceed.className="btn btn-secondary"; proceed.type="button"; proceed.style.marginLeft="8px";
      proceed.textContent=activeQuiz.index===4?"View result":"Next question";
      proceed.addEventListener("click",()=>{
        activeQuiz.index++;
        if(activeQuiz.index<5) renderQuizQuestion();
        else finishQuiz();
      });
      quizContent.appendChild(proceed);
      quizProgress.textContent="Question "+(activeQuiz.index+1)+" checked · Score "+activeQuiz.score;
    });
    quizContent.appendChild(next);
  }
  function finishQuiz(){
    const result={date:new Date().toISOString(),subject:activeQuiz.subject,chapter:activeQuiz.chapter,score:activeQuiz.score,total:5,percentage:activeQuiz.score*20,answers:activeQuiz.answers};
    saveQuizResult(result);
    setAvatarState(result.score>=3?"happy":"thinking");
    renderQuizHistory();
    quizProgress.textContent="Completed · "+result.score+"/5 ("+result.percentage+"%)";
    quizContent.innerHTML="";
    const h=document.createElement("h3"); h.textContent="Quiz complete: "+result.score+"/5"; quizContent.appendChild(h);
    const p=document.createElement("p"); p.textContent="Accuracy: "+result.percentage+"%. "+(result.score===5?"Excellent work!":result.score>=3?"Good effort. Review the explanations.":"Revise this chapter and try again."); quizContent.appendChild(p);
    const again=document.createElement("button"); again.className="btn"; again.type="button"; again.textContent="Try another 5 MCQs"; again.addEventListener("click",generateQuiz); quizContent.appendChild(again);
  }
  async function generateQuiz(){
    const user=typeof signedInUser!=="undefined"?signedInUser:null;
    if(!user||user.emailVerified!==true){quizContent.textContent="Please sign in with a verified student account first.";return;}
    if(busy||liveStarting||liveSocket){quizContent.textContent="Stop Live voice and wait for the tutor before starting a quiz.";return;}
    busy=true; quizGenerate.disabled=true; quizProgress.textContent="Generating…"; quizContent.textContent="Preparing five new MCQs. Please wait.";
    try{
      const token=await user.getIdToken();
      const prompt="Create exactly 5 original, non-repeated MDCAT MCQs for "+subject.value+(chapter.value?" chapter "+chapter.value:"")+" at Sindh Board "+level.value+" level. Return ONLY valid JSON, no markdown, in this exact schema: {\"questions\":[{\"question\":\"...\",\"options\":[\"...\",\"...\",\"...\",\"...\"],\"answer\":0,\"topic\":\"...\",\"difficulty\":\"...\",\"explanation\":\"...\"}]}. answer must be zero-based option index 0 to 3. Each question must have exactly four options, one unambiguous correct answer, and a concise accurate explanation. Vary concepts and difficulty.";
      const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},body:JSON.stringify({message:prompt,subject:subject.value,chapter:chapter.value,history:[]}),credentials:"omit"});
      const data=await res.json().catch(()=>({}));
      if(!res.ok) throw new Error(data.error||"Quiz request failed ("+res.status+").");
      activeQuiz={questions:parseQuiz(data.reply),index:0,score:0,answers:[],subject:subject.value,chapter:chapter.value};
      renderQuizQuestion();
    }catch(e){quizContent.textContent="Could not create quiz: "+(e.message||"Please try again.");quizProgress.textContent="Not started";}
    finally{busy=false;quizGenerate.disabled=false;}
  }
  quizGenerate.addEventListener("click",generateQuiz);
  renderQuizHistory();

  const liveStartButton=document.getElementById("ijm-live-start");
  const liveStopButton=document.getElementById("ijm-live-stop");
  const liveConsent=document.getElementById("ijm-live-consent");
  const liveMuteButton=document.getElementById("ijm-live-mute");
  const deviceCheckButton=document.getElementById("ijm-device-check"),deviceReport=document.getElementById("ijm-device-report");
  deviceCheckButton.addEventListener("click",async()=>{
    deviceCheckButton.disabled=true;deviceReport.textContent="Checking browser features…";
    const checks=[
      ["Secure connection",window.isSecureContext===true],
      ["Microphone API",!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia)],
      ["Live WebSocket",typeof window.WebSocket==="function"],
      ["Audio playback engine",!!(window.AudioContext||window.webkitAudioContext)],
      ["Speech recognition fallback",!!(window.SpeechRecognition||window.webkitSpeechRecognition)],
      ["Speech synthesis fallback",!!window.speechSynthesis],
      ["Local study storage",(()=>{try{const k="ijm-tutor-check-"+Date.now();localStorage.setItem(k,"1");localStorage.removeItem(k);return true;}catch(_){return false;}})()]
    ];
    let permission="not checked";
    try{if(navigator.permissions&&navigator.permissions.query){const p=await navigator.permissions.query({name:"microphone"});permission=p.state;} }catch(_){permission="not exposed by browser";}
    const lines=checks.map(([name,ok])=>(ok?"✓ ":"✕ ")+name+": "+(ok?"available":"not available"));
    lines.push("Microphone permission: "+permission+" (no permission prompt was opened)");
    const liveReady=checks.slice(0,4).every(x=>x[1]);
    deviceReport.textContent=(liveReady?"Live APIs appear available. ":"Some Live requirements are missing. ")+lines.join(" · ");
    deviceCheckButton.disabled=false;
  });
  const liveTokenEndpoint="https://janaiworker-staging.jahangeerahmedu.workers.dev/student-live-token";
  let liveSocket=null, liveStream=null, liveAudioContext=null, liveMicSource=null, liveProcessor=null;
  let liveNextPlayTime=0, liveOutputSources=[], liveAssistantBubble=null, liveAssistantBody=null, liveAssistantText="";
  let liveStopping=false, liveStarting=false, liveMuted=false, liveAttempt=0, liveEphemeralToken="", liveModelName="gemini-3.1-flash-live-preview", liveTokenExpiry=0, liveResumptionHandle="", liveResumeCount=0, liveResumeTimer=null;
  function bytesToBase64(bytes){let binary="";for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(i+0x8000,bytes.length)));return btoa(binary);}
  function downsamplePcm16(buffer,inputRate,outputRate){
    const ratio=inputRate/outputRate, length=Math.floor(buffer.length/ratio), pcm=new Int16Array(length);
    for(let i=0;i<length;i++){const start=Math.floor(i*ratio),end=Math.min(Math.floor((i+1)*ratio),buffer.length);let sum=0;for(let j=start;j<end;j++)sum+=buffer[j];const sample=Math.max(-1,Math.min(1,sum/Math.max(1,end-start)));pcm[i]=sample<0?sample*32768:sample*32767;}
    return pcm;
  }
  function stopLiveAudioOutput(){
    liveOutputSources.forEach(source=>{try{source.stop();}catch(_){}});
    liveOutputSources=[]; liveNextPlayTime=liveAudioContext?liveAudioContext.currentTime:0;
  }
  function playLivePcm(base64,mimeType){
    if(!liveAudioContext)return;
    const binary=atob(base64), bytes=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    const sampleCount=Math.floor(bytes.length/2), pcm=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength), sampleRate=Number((String(mimeType||"").match(/rate=(\\d+)/)||[])[1]||24000);
    const audioBuffer=liveAudioContext.createBuffer(1,sampleCount,sampleRate), channel=audioBuffer.getChannelData(0);let energy=0;
    for(let i=0;i<sampleCount;i++){channel[i]=pcm.getInt16(i*2,true)/32768;energy+=channel[i]*channel[i];}
    const rms=Math.sqrt(energy/Math.max(1,sampleCount));avatar.style.setProperty("--ijm-mouth-open",String(Math.max(0.45,Math.min(2.4,0.45+rms*9))));
    const source=liveAudioContext.createBufferSource(); source.buffer=audioBuffer; source.connect(liveAudioContext.destination);
    const now=liveAudioContext.currentTime; liveNextPlayTime=Math.max(liveNextPlayTime,now+0.025); source.start(liveNextPlayTime); liveNextPlayTime+=audioBuffer.duration;
    liveOutputSources.push(source); source.onended=()=>{liveOutputSources=liveOutputSources.filter(x=>x!==source);if(!liveOutputSources.length&&liveSocket&&liveSocket.readyState===WebSocket.OPEN){setAvatarState("listening");setStatus("Live tutor is listening…");}};
    setAvatarState("speaking"); setStatus("Live tutor speaking…");
  }
  function appendLiveTranscript(role,text){
    const value=String(text||""); if(!value)return;
    if(role==="user"){addMessage("user",value);history.push({role:"user",text:value});history=history.slice(-30);saveCurrentChat();return;}
    if(!liveAssistantBubble){liveAssistantBubble=document.createElement("div");liveAssistantBubble.className="ijm-tutor-msg";const label=document.createElement("b");label.textContent="Ijmatics Live Tutor";liveAssistantBody=document.createElement("div");liveAssistantBubble.append(label,liveAssistantBody);messages.appendChild(liveAssistantBubble);}
    liveAssistantText+=value; liveAssistantBody.textContent=liveAssistantText; messages.scrollTop=messages.scrollHeight;
  }
  function finishLiveTurn(){
    if(liveAssistantText){history.push({role:"model",text:liveAssistantText});history=history.slice(-30);saveCurrentChat();}
    liveAssistantBubble=null;liveAssistantBody=null;liveAssistantText="";
    if(liveSocket&&liveSocket.readyState===WebSocket.OPEN&&!liveOutputSources.length){setAvatarState("listening");setStatus("Live tutor is listening…");}
  }
  async function stopLive(){
    liveAttempt++;liveStopping=true;
    try{if(liveProcessor){liveProcessor.onaudioprocess=null;liveProcessor.disconnect();}}catch(_){}
    try{if(liveMicSource)liveMicSource.disconnect();}catch(_){}
    if(liveStream)liveStream.getTracks().forEach(track=>track.stop());
    stopLiveAudioOutput();
    if(liveSocket){const socket=liveSocket;liveSocket=null;socket.onclose=null;socket.onerror=null;try{socket.close(1000,"Student stopped live tutor");}catch(_){}}
    if(liveResumeTimer){clearTimeout(liveResumeTimer);liveResumeTimer=null;}
    if(liveAudioContext){const context=liveAudioContext;liveAudioContext=null;try{await context.close();}catch(_){}}
    liveStream=null;liveMicSource=null;liveProcessor=null;liveAssistantBubble=null;liveAssistantBody=null;liveAssistantText="";liveEphemeralToken="";liveResumptionHandle="";liveTokenExpiry=0;liveResumeCount=0;
    liveStartButton.disabled=false;liveStopButton.disabled=true;liveMuteButton.disabled=true;liveMuteButton.textContent="Mute mic";liveMuted=false;sendButton.disabled=false;micButton.disabled=false;resetButton.disabled=false;quizGenerate.disabled=false;setAvatarState("idle");setStatus("Live voice stopped.");liveStarting=false;liveStopping=false;
  }
  function connectLiveSocket(resumeHandle){
    if(!liveEphemeralToken||!liveAudioContext||liveStopping)return;
    const wsUrl="wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token="+encodeURIComponent(liveEphemeralToken);
    const socket=new WebSocket(wsUrl);liveSocket=socket;
    socket.onopen=()=>{
      if(liveSocket!==socket)return;
      socket.send(JSON.stringify({setup:{model:"models/"+liveModelName,responseModalities:["AUDIO"],sessionResumption:resumeHandle?{handle:resumeHandle}:{},inputAudioTranscription:{},outputAudioTranscription:{},contextWindowCompression:{slidingWindow:{}},speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:document.getElementById("ijm-live-voice").value}}}}}));
    };
    socket.onmessage=event=>{
      let packet;try{packet=JSON.parse(event.data);}catch(_){return;}
      if(packet.sessionResumptionUpdate&&packet.sessionResumptionUpdate.resumable&&packet.sessionResumptionUpdate.newHandle)liveResumptionHandle=packet.sessionResumptionUpdate.newHandle;
      if(packet.goAway){setStatus("Live session is reconnecting to keep the lesson active…");}
      if(packet.setupComplete){
        liveStarting=false;liveMuteButton.disabled=false;setAvatarState(liveMuted?"idle":"listening");setStatus(liveMuted?"Microphone muted. Tap Unmute mic to speak.":(resumeHandle?"Live lesson resumed. Continue speaking.":"Live tutor connected. Speak naturally."));
        if(!liveMicSource){
          liveMicSource=liveAudioContext.createMediaStreamSource(liveStream);
          liveProcessor=liveAudioContext.createScriptProcessor(4096,1,1);
          liveProcessor.onaudioprocess=e=>{
            if(liveMuted||!liveSocket||liveSocket.readyState!==WebSocket.OPEN)return;
            const pcm=downsamplePcm16(e.inputBuffer.getChannelData(0),liveAudioContext.sampleRate,16000);
            if(!pcm.length)return;
            liveSocket.send(JSON.stringify({realtimeInput:{audio:{mimeType:"audio/pcm;rate=16000",data:bytesToBase64(new Uint8Array(pcm.buffer))}}}));
          };
          liveMicSource.connect(liveProcessor);liveProcessor.connect(liveAudioContext.destination);
        }
      }
      const content=packet.serverContent;
      if(content){
        if(content.inputTranscription&&content.inputTranscription.text)appendLiveTranscript("user",content.inputTranscription.text);
        if(content.outputTranscription&&content.outputTranscription.text)appendLiveTranscript("model",content.outputTranscription.text);
        if(content.modelTurn&&Array.isArray(content.modelTurn.parts))content.modelTurn.parts.forEach(part=>{if(part.inlineData&&part.inlineData.data)playLivePcm(part.inlineData.data,part.inlineData.mimeType);});
        if(content.interrupted)stopLiveAudioOutput();
        if(content.turnComplete)finishLiveTurn();
      }
    };
    socket.onerror=()=>{if(!liveStopping)setStatus("Live connection issue. Trying to recover…",true);};
    socket.onclose=event=>{
      if(liveSocket!==socket||liveStopping)return;
      liveSocket=null;
      const canResume=!!liveResumptionHandle&&Date.now()<liveTokenExpiry&&liveResumeCount<2;
      if(canResume){
        liveResumeCount++;liveNextPlayTime=liveAudioContext?liveAudioContext.currentTime:0;
        setStatus("Reconnecting Live lesson ("+liveResumeCount+"/2)…");
        if(liveResumeTimer)clearTimeout(liveResumeTimer);
        liveResumeTimer=setTimeout(()=>{liveResumeTimer=null;if(!liveStopping)connectLiveSocket(liveResumptionHandle);},350);
      }else{
        setStatus("Live session ended ("+event.code+"). Start a new session to continue.",true);
        stopLive();
      }
    };
  }
  async function startLive(){
    if(!liveConsent.checked){setStatus("Please read and accept the Live audio notice before starting.",true);return;}
    const user=typeof signedInUser!=="undefined"?signedInUser:null;
    if(!user||user.emailVerified!==true){setStatus("Sign in with a verified student account first.",true);return;}
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||!window.WebSocket){setStatus("Live voice needs a supported browser and microphone.",true);return;}
    if(liveSocket||liveStarting||busy)return;
    const attempt=++liveAttempt;liveStarting=true;
    if(recognition)recognition.abort();stopSpeaking();
    liveStartButton.disabled=true;liveStopButton.disabled=false;liveMuteButton.disabled=true;liveMuted=false;liveMuteButton.textContent="Mute mic";sendButton.disabled=false;micButton.disabled=true;resetButton.disabled=true;quizGenerate.disabled=true;setAvatarState("thinking");setStatus("Requesting microphone permission…");
    try{
      const AudioContextClass=window.AudioContext||window.webkitAudioContext;
      if(!AudioContextClass)throw new Error("Audio streaming is not supported by this browser.");
      liveAudioContext=new AudioContextClass();await liveAudioContext.resume();if(attempt!==liveAttempt)return;
      liveStream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});if(attempt!==liveAttempt){liveStream.getTracks().forEach(track=>track.stop());liveStream=null;return;}
      const idToken=await user.getIdToken();
      const response=await fetch(liveTokenEndpoint,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+idToken},body:JSON.stringify({subject:subject.value,chapter:chapter.value,level:level.value,mode:learningMode.value,language:voiceLanguage.value,voiceName:document.getElementById("ijm-live-voice").value,studyMemory:String(readLocal(memoryKey(),"")||"").slice(0,2500),history:history.slice(-8).map(item=>({role:item.role,text:String(item.text||"").slice(0,700)}))}),credentials:"omit"});
      const tokenData=await response.json().catch(()=>({}));
      if(attempt!==liveAttempt)return;
      if(!response.ok||!tokenData.token)throw new Error(tokenData.error||"Could not start Live voice ("+response.status+").");
      liveEphemeralToken=tokenData.token;liveModelName=tokenData.model;liveTokenExpiry=Date.parse(tokenData.expiresAt)||Date.now()+15*60*1000;liveResumptionHandle="";liveResumeCount=0;
      connectLiveSocket("");
    }catch(error){await stopLive();setStatus("Live voice could not start: "+(error.message||"Please try again."),true);}
  }
  liveStartButton.addEventListener("click",startLive);
  liveStopButton.addEventListener("click",stopLive);
  liveMuteButton.addEventListener("click",()=>{if(!liveStream)return;liveMuted=!liveMuted;liveStream.getAudioTracks().forEach(track=>track.enabled=!liveMuted);liveMuteButton.textContent=liveMuted?"Unmute mic":"Mute mic";liveMuteButton.setAttribute("aria-pressed",String(liveMuted));setAvatarState(liveMuted?"idle":"listening");setStatus(liveMuted?"Microphone muted; no audio is sent.":"Microphone unmuted; Live tutor is listening.");});
  document.addEventListener("visibilitychange",()=>{if(document.hidden){if(recognition)recognition.stop();if(liveStarting||liveSocket)stopLive();stopSpeaking();}});
  window.addEventListener("pagehide",()=>{if(liveStream)liveStream.getTracks().forEach(track=>track.stop());if(liveSocket)try{liveSocket.close(1000,"Page hidden");}catch(_){}stopSpeaking();});

  const micButton = document.getElementById("ijm-tutor-mic");
  const stopMicButton = document.getElementById("ijm-tutor-stop-mic");
  const stopSpeechButton = document.getElementById("ijm-tutor-stop-speech");
  const voiceLanguage = document.getElementById("ijm-voice-language");
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  function stopSpeaking(){ if ("speechSynthesis" in window) window.speechSynthesis.cancel(); setAvatarState("idle"); }
  function speakReply(){
    if (!("speechSynthesis" in window)) { setStatus("Speech output is not supported.", true); return; }
    const replies = messages.querySelectorAll(".ijm-tutor-msg:not(.user) div");
    if (!replies.length) return;
    stopSpeaking();
    const utterance = new SpeechSynthesisUtterance(replies[replies.length-1].textContent);
    utterance.lang = voiceLanguage.value; utterance.rate = 0.92;
    utterance.onstart = () => {setStatus("Speaking answer…");setAvatarState("speaking");};
    utterance.onboundary = () => {if(!avatar.classList.contains("speaking"))setAvatarState("speaking");};
    utterance.onerror = () => {setAvatarState("idle");setStatus("Speech playback stopped.",true);};
    utterance.onend = () => {setStatus("Ready.");setAvatarState("idle");};
    window.speechSynthesis.speak(utterance);
  }
  function startListening(){
    if (!SpeechRecognition) { setStatus("Voice input unavailable. Please type your question.", true); return; }
    if (busy || liveStarting || liveSocket) return;
    recognition = new SpeechRecognition(); recognition.lang = voiceLanguage.value;
    recognition.continuous = false; recognition.interimResults = true;
    recognition.onstart = () => { micButton.disabled = true; stopMicButton.disabled = false; setStatus("Listening…"); setAvatarState("listening"); };
    recognition.onresult = event => { let text = ""; for(let i=0;i<event.results.length;i++) text += event.results[i][0].transcript + " "; input.value = text.trim(); };
    recognition.onerror = event => setStatus("Microphone issue: " + event.error, true);
    recognition.onend = () => { micButton.disabled = false; stopMicButton.disabled = true; recognition = null; setAvatarState("idle"); setStatus(input.value.trim() ? "Review your words, then tap Ask tutor." : "No speech captured. Type instead."); };
    try { recognition.start(); } catch (_) { setStatus("Could not start microphone.", true); }
  }
  micButton.addEventListener("click", startListening);
  stopMicButton.addEventListener("click", () => { if(recognition) recognition.stop(); });
  stopSpeechButton.addEventListener("click", stopSpeaking);
  setAvatarState("idle");
  subject.addEventListener("change", refreshChapters);
  chapter.addEventListener("change", () => { memoryStatus.textContent = ""; });
  form.addEventListener("submit", sendQuestion);
  resetButton.addEventListener("click", startNewChat);
  refreshChapters();
  addMessage("model", "Assalam-o-Alaikum! Select your subject and chapter, then ask your MDCAT question. I can explain in simple Urdu or English.");
})();
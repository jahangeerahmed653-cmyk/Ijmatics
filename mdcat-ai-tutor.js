/* Ijmatics student AI tutor. Existing Firebase session + production AI Worker. */
(function () {
"use strict";
const root=document.getElementById("ijm-student-tutor-root"); if(!root)return;
const API="https://janaiworker.jahangeerahmedu.workers.dev", STORE="ijmatics_student_tutor_v1";
const subjects=["Biology","Chemistry","Physics","Logical Reasoning"];
const $=id=>root.querySelector("#"+id);
let history=[],busy=false,recognition=null;
root.innerHTML=`
<style>
#ijm-tutor-card{background:#fff;border:1px solid var(--border);border-radius:12px;overflow:hidden;box-shadow:var(--shadow)}
#ijm-tutor-toolbar{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;padding:14px;border-bottom:1px solid var(--border)}
#ijm-tutor-toolbar label{display:block;font-size:13px;font-weight:700;color:#526168;margin-bottom:6px}
#ijm-tutor-toolbar select,#ijm-tutor-toolbar input,#ijm-tutor-notes{width:100%;padding:10px;border:1px solid var(--border);border-radius:8px;background:#fff;color:#263238;font:inherit;font-size:14px;min-width:0}
 #ijm-tutor-chat{height:50vh;min-height:380px;max-height:620px;overflow:auto;padding:15px;display:flex;flex-direction:column;gap:11px;background:#fbfdfd}
.ijm-tutor-msg{max-width:88%;padding:13px 15px;border-radius:11px;background:#eef2f3;font-size:16px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}
.ijm-tutor-msg.user{align-self:flex-end;background:#e0f2f1}.ijm-tutor-msg.ai{align-self:flex-start}
.ijm-tutor-msg b{display:block;font-size:12px;color:var(--teal);margin-bottom:5px}
#ijm-tutor-compose{display:flex;gap:8px;padding:12px;border-top:1px solid var(--border)}
#ijm-tutor-input{flex:1;min-width:0;min-height:45px;max-height:130px;resize:vertical;padding:11px;border:1px solid var(--border);border-radius:9px;font:inherit;font-size:15px}
#ijm-tutor-actions{display:flex;gap:7px;flex-wrap:wrap;padding:0 12px 12px}
#ijm-tutor-status{font-size:11px;color:var(--muted);padding:0 14px 12px}
#ijm-tutor-usage{margin-left:auto;color:var(--teal);font-weight:700}
#ijm-tutor-notes{min-height:90px;resize:vertical}
.ijm-tutor-note-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
@media(max-width:600px){#ijm-tutor-toolbar{grid-template-columns:1fr 1fr}#ijm-tutor-chat{height:50vh;min-height:340px;max-height:560px}.ijm-tutor-msg{max-width:96%;font-size:15px}}
</style>
<div id="ijm-tutor-card">
<div id="ijm-tutor-toolbar">
<div><label for="ijm-tutor-subject">Subject</label><select id="ijm-tutor-subject">${subjects.map(x=>'<option>'+x+'</option>').join("")}</select></div>
<div><label for="ijm-tutor-chapter">Chapter / topic</label><input id="ijm-tutor-chapter" placeholder="e.g. AC Circuits"></div>
<div><label for="ijm-tutor-mode">Learning mode</label><select id="ijm-tutor-mode"><option value="tutor">Explain a concept</option><option value="explain">Step-by-step solution</option><option value="mcq">MCQ practice</option><option value="plan">Study guidance</option><option value="review">Review my answer</option></select></div>
</div>
<div id="ijm-tutor-chat" role="log" aria-live="polite"></div>
<div id="ijm-tutor-compose"><textarea id="ijm-tutor-input" placeholder="Ask your question in Urdu or English…" maxlength="6500"></textarea><button id="ijm-tutor-send" class="btn" type="button">Send</button></div>
<div id="ijm-tutor-actions">
<button id="ijm-tutor-mic" class="btn btn-secondary" type="button">Speak question</button><button id="ijm-tutor-stop-mic" class="btn btn-secondary" type="button">Stop mic</button>
<button id="ijm-tutor-read" class="btn btn-secondary" type="button">Read answer</button><button id="ijm-tutor-stop-read" class="btn btn-secondary" type="button">Stop voice</button>
<button id="ijm-tutor-clear" class="btn btn-secondary" type="button">New chat</button><span id="ijm-tutor-usage"></span>
</div><div id="ijm-tutor-status" aria-live="polite">Checking your sign-in…</div><p style="font-size:10px;color:var(--muted);padding:0 14px 12px">Optional microphone uses your browser speech-recognition service; audio handling depends on that provider. You can type instead.</p></div>
<div class="card" style="margin-top:14px">
<h3 style="font-size:14px;margin-bottom:7px">My study memory (this device only)</h3>
<p style="font-size:11px;color:var(--muted);margin-bottom:9px">Save short reminders or weak topics. They can be included in your next tutor question.</p>
<textarea id="ijm-tutor-notes" maxlength="3000" placeholder="Example: I often confuse XL and XC at resonance."></textarea>
<div class="ijm-tutor-note-actions"><button id="ijm-tutor-save-notes" class="btn" type="button">Save notes</button><button id="ijm-tutor-clear-notes" class="btn btn-secondary" type="button">Clear notes</button></div>
<p id="ijm-tutor-note-status" style="font-size:11px;color:var(--muted);margin-top:8px"></p></div>`;
const chat=$("ijm-tutor-chat"),input=$("ijm-tutor-input"),status=$("ijm-tutor-status"),sendButton=$("ijm-tutor-send"),usageLabel=$("ijm-tutor-usage"),notes=$("ijm-tutor-notes");
function setStatus(m,b){status.textContent=m;status.style.color=b?"#b42318":"var(--muted)";}
function currentUser(){return typeof signedInUser!=="undefined"?signedInUser:null;}
function storageKey(){const u=currentUser();return STORE+"_"+(u&&u.uid?u.uid:"local");}
function readNotes(){try{return localStorage.getItem(storageKey())||"";}catch(_){return "";}}
function writeNotes(v){try{localStorage.setItem(storageKey(),v);return true;}catch(_){return false;}}
function addMessage(role,message){const n=document.createElement("div");n.className="ijm-tutor-msg "+(role==="user"?"user":"ai");const b=document.createElement("b");b.textContent=role==="user"?"You":"Ijmatics AI Tutor";const s=document.createElement("span");s.textContent=message;n.append(b,s);chat.appendChild(n);chat.scrollTop=chat.scrollHeight;}
function clearChat(){history=[];chat.replaceChildren();addMessage("ai","Assalam-o-Alaikum! Select your subject and topic, then ask me to explain it slowly in simple Urdu or English. I can also guide you through MCQ practice.");}
async function getToken(){const u=currentUser();if(!u)throw new Error("Please sign in to Ijmatics first.");if(u.emailVerified!==true)throw new Error("Please verify your email before using the AI tutor.");return u.getIdToken();}
async function refreshUsage(){try{const token=await getToken();const r=await fetch(API+"/student-usage",{headers:{Authorization:"Bearer "+token},credentials:"omit"});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"Usage information is unavailable.");usageLabel.textContent=d.usage?(d.usage.remainingToday+" / "+d.usage.dailyLimit+" requests left today"):"";if(d.enabled===false)setStatus("AI tutor is temporarily disabled by the administrator.",true);}catch(e){usageLabel.textContent="";setStatus(e.message||"Sign-in required.",true);}}
async function ask(question,overrideMode){
if(busy)return;const clean=String(question||"").trim();if(!clean)return;const u=currentUser();if(!u){setStatus("Please sign in to Ijmatics first.",true);return;}if(u.emailVerified!==true){setStatus("Please verify your email before using the AI tutor.",true);return;}
const subject=$("ijm-tutor-subject").value,chapter=$("ijm-tutor-chapter").value.trim(),mode=overrideMode||$("ijm-tutor-mode").value,memory=readNotes().trim();
const prompt=["Subject: "+subject,chapter?"Chapter/topic: "+chapter:"","Please respond in simple Urdu or English as appropriate.","Student request: "+clean,memory?"Student's saved study memory (device-local; use only if relevant): "+memory:""].filter(Boolean).join("\\n");
addMessage("user",clean);history.push({role:"user",text:clean});history=history.slice(-8);input.value="";busy=true;sendButton.disabled=true;setStatus("Tutor is thinking…");
try{const token=await u.getIdToken();const r=await fetch(API+"/student-chat",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({message:prompt,subject:subject,mode:mode,section:"mdcat",history:history.slice(0,-1).map(x=>({role:x.role,text:x.text.slice(0,4000)}))}),credentials:"omit"});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||("Tutor request failed ("+r.status+")."));const reply=String(d.reply||"").trim();if(!reply)throw new Error("Tutor returned an empty answer.");addMessage("ai",reply);history.push({role:"model",text:reply});history=history.slice(-8);if(d.usage)usageLabel.textContent=d.usage.remainingToday+" / "+d.usage.dailyLimit+" requests left today";setStatus("Answer ready. Check important facts against your textbook.");}
catch(e){addMessage("ai","Request failed: "+(e.message||"Please try again."));setStatus(e.message||"Request failed.",true);}finally{busy=false;sendButton.disabled=false;}
}
sendButton.addEventListener("click",()=>ask(input.value));
input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();ask(input.value);}});
$("ijm-tutor-clear").addEventListener("click",clearChat);
$("ijm-tutor-save-notes").addEventListener("click",()=>{$("ijm-tutor-note-status").textContent=writeNotes(notes.value.slice(0,3000))?"Saved on this device.":"Could not save notes in this browser.";});
$("ijm-tutor-clear-notes").addEventListener("click",()=>{notes.value="";writeNotes("");$("ijm-tutor-note-status").textContent="Device-local notes cleared.";});
$("ijm-tutor-read").addEventListener("click",()=>{if(!("speechSynthesis"in window)){setStatus("Text-to-speech is not supported.",true);return;}const last=chat.querySelector(".ijm-tutor-msg.ai:last-child span");if(!last){setStatus("No answer to read yet.",true);return;}speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(last.textContent);utterance.lang=/[\u0600-\u06FF]/.test(last.textContent)?"ur-PK":"en-US";speechSynthesis.speak(utterance);});
$("ijm-tutor-stop-read").addEventListener("click",()=>{if("speechSynthesis"in window)speechSynthesis.cancel();});
$("ijm-tutor-mic").addEventListener("click",()=>{const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){setStatus("Speech recognition is not supported. You can type instead.",true);return;}if(recognition)recognition.stop();recognition=new SR();recognition.lang="ur-PK";recognition.interimResults=false;recognition.maxAlternatives=1;recognition.onresult=e=>{input.value=e.results[0][0].transcript;setStatus("Voice converted to text. Review it, then press Send.");};recognition.onerror=()=>setStatus("Microphone recognition failed. Check browser permission.",true);recognition.start();setStatus("Listening…");});
$("ijm-tutor-stop-mic").addEventListener("click",()=>{if(recognition)recognition.stop();setStatus("Microphone stopped.");});
document.addEventListener("visibilitychange",()=>{if(document.hidden){if(recognition)recognition.stop();if("speechSynthesis"in window)speechSynthesis.cancel();}});
notes.value=readNotes();clearChat();refreshUsage();
if(typeof auth!=="undefined"&&auth&&typeof auth.onAuthStateChanged==="function")auth.onAuthStateChanged(()=>{notes.value=readNotes();refreshUsage();});
window.ijmaticsStudentTutorAsk=ask;
})();
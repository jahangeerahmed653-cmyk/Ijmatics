/* Ijmatics public test links — guest test page + administrator link manager */
(() => {
'use strict';
const API='https://ijmatics-result-engine.jahangeerahmedu.workers.dev';
const ADMIN='jahangeerahmedu@gmail.com';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tokenFromUrl=()=>new URL(location.href).searchParams.get('public-test');
async function req(path,method='GET',body,token){
 const headers={'Content-Type':'application/json'};
 if(token)headers.Authorization='Bearer '+token;
 const res=await fetch(API+path,{method,headers,body:body?JSON.stringify(body):undefined});
 const data=await res.json().catch(()=>({}));
 if(!res.ok)throw new Error(data.error||'Request failed ('+res.status+').');
 return data;
}
function style(){
 if($('ijm-public-style'))return;
 const s=document.createElement('style');s.id='ijm-public-style';s.textContent=`
 #ijm-public-root{position:fixed;inset:0;z-index:999999;background:#f4f6fb;color:#182235;overflow:auto;font-family:Inter,Arial,sans-serif;padding:18px}
 #ijm-public-root *{box-sizing:border-box} .ijm-wrap{max-width:850px;margin:20px auto;background:white;border:1px solid #e3e8f0;border-radius:16px;padding:22px;box-shadow:0 12px 40px #17243a12}
 .ijm-brand{font-weight:800;color:#17345f;letter-spacing:.3px}.ijm-muted{color:#66758b}.ijm-q{padding:16px 0;border-bottom:1px solid #e8edf4}
 .ijm-opt{display:block;padding:10px 12px;margin:7px 0;border:1px solid #dce3ed;border-radius:9px;cursor:pointer}.ijm-opt:has(input:checked){border-color:#315d9b;background:#edf4ff}
 .ijm-input{width:100%;padding:12px;border:1px solid #d5deea;border-radius:9px;font:inherit;margin:6px 0 14px}
 .ijm-btn{border:0;border-radius:9px;padding:12px 16px;background:#173e70;color:white;font-weight:700;cursor:pointer;margin:8px 6px 0 0}.ijm-btn.alt{background:#e9eef6;color:#20334e}.ijm-result{font-size:20px;font-weight:800;margin:14px 0}
 #ijm-admin-card{margin:18px 0;padding:18px;border:1px solid var(--border,#dce3ed);border-radius:14px;background:var(--card,#fff)}
 #ijm-admin-card table{width:100%;border-collapse:collapse;font-size:13px}#ijm-admin-card td,#ijm-admin-card th{padding:9px;border-bottom:1px solid #e4e9f0;text-align:left}
 @media(max-width:600px){#ijm-public-root{padding:6px}.ijm-wrap{padding:15px;margin:8px auto}}
 `;document.head.appendChild(s);
}
function root(){let n=$('ijm-public-root');if(!n){n=document.createElement('div');n.id='ijm-public-root';document.body.appendChild(n)}return n}
async function renderGuest(token){
 style();document.body.style.overflow='hidden';const n=root();
 n.innerHTML='<div class="ijm-wrap"><div class="ijm-brand">IJMATICS · SHARED TEST</div><h2>Loading test…</h2><p class="ijm-muted">Please wait.</p></div>';
 try{
  const data=await req('/public-tests/'+encodeURIComponent(token));const test=data.test,qs=data.questions||[];
  if(!qs.length)throw new Error('This test has no questions.');
  n.innerHTML='<div class="ijm-wrap"><div class="ijm-brand">IJMATICS · PUBLIC TEST</div><h1>'+esc(test.title)+'</h1><p class="ijm-muted">'+esc([test.subject,test.chapter].filter(Boolean).join(' · '))+' · '+qs.length+' questions'+(test.durationMin?' · '+test.durationMin+' minutes':'')+'</p><label>Your name (optional)<input id="ijm-name" class="ijm-input" maxlength="80" placeholder="Enter your name"></label><div id="ijm-questions"></div><button class="ijm-btn" id="ijm-submit">Submit test</button><p class="ijm-muted">Your answers are marked securely after submission. No account is required.</p></div>';
  const qroot=$('ijm-questions');
  qroot.innerHTML=qs.map((q,i)=>'<div class="ijm-q"><b>Q'+(i+1)+'. '+esc(q.question||'')+'</b>'+(q.imageUrl?'<p><img src="'+esc(q.imageUrl)+'" alt="" style="max-width:100%;max-height:260px"></p>':'')+(q.options||[]).map((o,j)=>'<label class="ijm-opt"><input type="radio" name="ijm-q-'+i+'" value="'+j+'"> '+String.fromCharCode(65+j)+'. '+esc(o)+'</label>').join('')+'</div>').join('');
  $('ijm-submit').onclick=async()=>{
   const btn=$('ijm-submit');btn.disabled=true;btn.textContent='Submitting…';
   try{
    const selected=qs.map((q,i)=>{const x=document.querySelector('input[name="ijm-q-'+i+'"]:checked');return x?Number(x.value):-1});
    const result=await req('/public-tests/'+encodeURIComponent(token),'POST',{name:$('ijm-name').value,selected});
    n.innerHTML='<div class="ijm-wrap"><div class="ijm-brand">IJMATICS · TEST RESULT</div><h1>Submission received</h1><div class="ijm-result">'+result.score+' / '+result.total+' ('+result.percentage+'%)</div><p class="ijm-muted">Your attempt has been saved separately. Attempt ID: '+esc(result.attemptId)+'</p><h2>Answer review</h2><div>'+ (result.review||[]).map(r=>'<div class="ijm-q"><b>Q'+r.question+'. '+esc(r.prompt)+'</b><p>'+((r.options||[]).map((o,j)=>'<span style="display:block;color:'+(j===r.correctAnswer?'#16804a':'inherit')+'">'+String.fromCharCode(65+j)+'. '+esc(o)+(j===r.correctAnswer?' ✓':'')+'</span>').join(''))+'</p><p><b>'+(r.isCorrect?'Correct':'Incorrect / unanswered')+'</b></p>'+(r.explanation?'<p class="ijm-muted">'+esc(r.explanation)+'</p>':'')+'</div>').join('')+'</div></div>';
   }catch(e){btn.disabled=false;btn.textContent='Submit test';alert(e.message)}
  };
 }catch(e){n.innerHTML='<div class="ijm-wrap"><div class="ijm-brand">IJMATICS</div><h2>Test unavailable</h2><p>'+esc(e.message)+'</p><p class="ijm-muted">Ask the administrator to check the shared test link.</p></div>'}
}
async function adminToken(){const u=window.firebase?.auth?.().currentUser;if(!u||String(u.email||'').toLowerCase()!==ADMIN)return null;return u.getIdToken()}
async function adminPanel(){
 const section=$('page-admin-dashboard');if(!section||$('ijm-admin-card'))return;
 const card=document.createElement('div');card.id='ijm-admin-card';
 card.innerHTML='<h2 style="margin-top:0">Public Test Links</h2><p class="ijm-muted">Create WhatsApp-shareable tests that students can attempt without signing in. Links stay active until disabled.</p><div id="ijm-public-admin-status" class="ijm-muted">Loading published tests…</div><div style="display:flex;gap:8px;flex-wrap:wrap"><select id="ijm-exam-select" class="ijm-input" style="flex:1;min-width:200px"><option value="">Select a published test</option></select><button class="ijm-btn" id="ijm-create-link">Create share link</button></div><div id="ijm-new-link"></div><h3>Existing links</h3><div id="ijm-links">Loading…</div>';
 const anchor=section.querySelector('.subtitle');(anchor?.parentNode||section).insertBefore(card,anchor?anchor.nextSibling:section.firstChild);
 const status=$('ijm-public-admin-status');let auth;
 try{auth=await adminToken();if(!auth){card.remove();return}
  const exams=await req('/admin/mcq/exams','GET',null,auth);const list=exams.exams||[];
  $('ijm-exam-select').innerHTML='<option value="">Select a published test</option>'+list.filter(x=>x.published).map(x=>'<option value="'+esc(x.examId||x.exam_id)+'">'+esc(x.title)+' · '+esc(x.subject||'')+'</option>').join('');
  $('ijm-create-link').onclick=async()=>{const id=$('ijm-exam-select').value;if(!id){status.textContent='Select a test first.';return}try{const out=await req('/admin/public-tests','POST',{examId:id},auth);const share=location.origin+location.pathname+'?public-test='+out.token;$('ijm-new-link').innerHTML='<p><b>'+esc(out.title)+'</b></p><input class="ijm-input" readonly value="'+esc(share)+'" id="ijm-share-url"><button class="ijm-btn" id="ijm-copy-link">Copy link</button><a class="ijm-btn alt" style="display:inline-block;text-decoration:none" target="_blank" rel="noopener" href="'+esc(share)+'">Open test</a>'; $('ijm-copy-link').onclick=async()=>{try{await navigator.clipboard.writeText(share);status.textContent='Link copied. Share it on WhatsApp.'}catch(e){$('ijm-share-url').select();document.execCommand('copy');status.textContent='Link copied.'}};await loadLinks(auth)}catch(e){status.textContent=e.message}};
  await loadLinks(auth);status.textContent='Ready. Only published tests with a complete server-side answer key can be shared.';
 }catch(e){status.textContent=e.message}
}
async function loadLinks(auth){
 const d=await req('/admin/public-tests','GET',null,auth),items=d.links||[];
 $('ijm-links').innerHTML=items.length?'<table><thead><tr><th>Test</th><th>Attempts</th><th>Status</th><th>Actions</th></tr></thead><tbody>'+items.map(x=>'<tr><td>'+esc(x.title)+'<br><small>'+esc(x.subject||'')+' · '+new Date(x.created_at_ms).toLocaleString()+'</small></td><td>'+Number(x.attempt_count||0)+'</td><td>'+(x.disabled_at_ms?'Disabled':'Active')+'</td><td><button class="ijm-btn alt" data-attempts="'+esc(x.link_id)+'">Attempts</button> '+(!x.disabled_at_ms?'<button class="ijm-btn" data-disable="'+esc(x.link_id)+'">Disable</button>':'')+'</td></tr>').join('')+'</tbody></table><div id="ijm-attempt-detail"></div>':'<p class="ijm-muted">No shared tests yet.</p>';
 $('ijm-links').querySelectorAll('[data-disable]').forEach(b=>b.onclick=async()=>{if(!confirm('Disable this public test link? Existing attempts will remain saved.'))return;try{await req('/admin/public-tests/'+encodeURIComponent(b.dataset.disable)+'/disable','POST',{},auth);await loadLinks(auth)}catch(e){alert(e.message)}});
 $('ijm-links').querySelectorAll('[data-attempts]').forEach(b=>b.onclick=async()=>{try{const d=await req('/admin/public-tests?linkId='+encodeURIComponent(b.dataset.attempts),'GET',null,auth);$('ijm-attempt-detail').innerHTML='<h4>Saved attempts ('+(d.attempts||[]).length+')</h4>'+((d.attempts||[]).map(a=>'<p>'+esc(a.participant_name||'Guest')+' — '+a.score+'/'+a.total+' — '+new Date(a.submitted_at_ms).toLocaleString()+'</p>').join('')||'<p>No submissions yet.</p>')}catch(e){alert(e.message)}});
}
function boot(){
 const token=tokenFromUrl();if(token){renderGuest(token);return}
 const run=()=>{if(window.firebase?.auth?.().currentUser?.email?.toLowerCase()===ADMIN)adminPanel()};
 document.addEventListener('click',e=>{if(e.target.closest('#admin-nav-item,[data-page="admin-dashboard"]'))setTimeout(run,250)});
 setInterval(()=>{if($('page-admin-dashboard')&&!$('page-admin-dashboard').classList.contains('hidden'))run()},1200);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
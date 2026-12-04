/* Irmatics Jan AI — Gemini-backed, verified-admin only. */
(function(){
  'use strict';
  const AI_ENDPOINT = 'https://janaiworker-staging.jahangeerahmedu.workers.dev/chat';
const ADMIN_EMAIL_AI = 'jahangeerahmedu@gmail.com';
  let history = [];
  let pending = [];
  let busy = false;
  const isAdmin = () => typeof signedInUser !== 'undefined' && !!signedInUser &&
    signedInUser.emailVerified === true && String(signedInUser.email || '').toLowerCase() === ADMIN_EMAIL_AI;
  const el = id => document.getElementById(id);
  function addMessage(role, text) {
    const host = el('ij-ai-messages'); if (!host) return;
    const item = document.createElement('div');
    item.style.cssText = 'padding:10px 12px;border:1px solid var(--border,#ddd);border-radius:10px;margin:8px 0;background:'+(role==='user'?'rgba(0,123,131,.08)':'var(--card,#fff)');
    const label = document.createElement('b'); label.textContent = role==='user'?'You':'Jan AI';
    const body = document.createElement('div'); body.style.cssText='white-space:pre-wrap;margin-top:5px;overflow-wrap:anywhere'; body.textContent=text;
    item.append(label,body); host.appendChild(item); host.scrollTop=host.scrollHeight;
  }
  function status(text, bad=false) { const n=el('ij-ai-status'); if(n){n.textContent=text;n.style.color=bad?'#b42318':'var(--muted,#666)';} }
  function renderPending(actions) {
    pending=Array.isArray(actions)?actions:[];
    const area=el('ij-ai-confirm-area'); if(!area)return;
    area.replaceChildren();
    if(!pending.length)return;
    const note=document.createElement('p'); note.textContent='Jan AI prepared '+pending.length+' action(s). Nothing has been saved or deleted yet. This signed approval expires in five minutes. Review the exact record and proposed fields below, then confirm only if correct.';
    const preview=pending[0]?.preview;
    if(preview){
      const heading=document.createElement('b'); heading.textContent=(preview.operation||'Review action')+' — '+(preview.collection||'content'); area.append(heading);
      const details=document.createElement('pre'); details.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;max-height:220px;overflow:auto;padding:10px;border:1px solid var(--border,#ddd);border-radius:8px;background:var(--input-bg,#fff);font:12px/1.45 monospace';
      details.textContent=JSON.stringify({documentId:preview.documentId||preview.record?.id||undefined,currentRecord:preview.currentRecord||preview.record||undefined,proposedFields:preview.proposedFields||undefined},null,2);
      area.append(details);
    }
    const btn=document.createElement('button'); btn.type='button'; btn.className='btn'; btn.textContent='Confirm Action'; btn.onclick=confirmPending;
    const cancel=document.createElement('button'); cancel.type='button'; cancel.className='btn btn-secondary'; cancel.style.marginLeft='8px'; cancel.textContent='Cancel'; cancel.onclick=()=>{pending=[];area.replaceChildren();status('Pending changes cancelled.');};
    area.append(note,btn,cancel);
  }
  async function request(payload) {
    if(!isAdmin()) throw new Error('Only the verified administrator can use this assistant.');
    const token=await signedInUser.getIdToken(true);
    const response=await fetch(AI_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(payload)});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error||('AI request failed ('+response.status+').'));
    return data;
  }
  async function send() {
    if(busy||!isAdmin())return;
    const input=el('ij-ai-input'); const message=input?.value.trim(); if(!message)return;
    input.value=''; addMessage('user',message); history.push({role:'user',text:message});
    busy=true; const button=el('ij-ai-send'); if(button)button.disabled=true; status('Thinking…');
    try {
      const data=await request({message,history:history.slice(-10)});
      const reply=String(data.reply||'No response returned.'); addMessage('model',reply); history.push({role:'model',text:reply});
      if(Array.isArray(data.actions)&&data.actions.length) addMessage('model',data.actions.join('\n'));
      renderPending(data.pendingActions); status(data.pendingActions?.length?'Waiting for your confirmation.':'Ready.');
    } catch(e) { addMessage('model','Error: '+(e.message||'Unable to contact AI service.')); status('Request failed.',true); }
    finally {busy=false;if(button)button.disabled=false;}
  }
  async function confirmPending() {
    if(busy||!pending.length||!isAdmin())return;
    const approvalToken=pending[0]?.approvalToken; if(!approvalToken){status('This approval is missing. Please prepare the notice again.',true);return;} busy=true; const button=el('ij-ai-confirm-area')?.querySelector('button'); if(button)button.disabled=true; status('Verifying approval and saving…');
    try {
      const data=await request({approveChanges:true,approvalToken});
      addMessage('model',String(data.reply||'Changes saved.')+(data.actions?.length?'\n'+data.actions.join('\n'):''));
      pending=[];renderPending([]);status('Confirmed changes saved.');
    } catch(e) { addMessage('model','Save error: '+(e.message||'Unable to save changes.'));status('Save failed.',true);if(button)button.disabled=false; }
    finally {busy=false;}
  }
  function mount() {
    const dashboard=el('page-admin-dashboard'); if(!dashboard||!isAdmin())return;
    let card=el('ijmatics-admin-ai-card');
    if(!card){
      card=document.createElement('section'); card.id='ijmatics-admin-ai-card'; card.className='card';
      card.style.cssText='margin:16px 0;border:1px solid var(--border,#ddd);border-top:3px solid #007b83';
      card.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><div><h3 style="margin:0 0 4px">Jan AI Assistant</h3><small>Private assistant for the verified Irmatics administrator</small></div><span style="font-size:11px;padding:4px 8px;border-radius:20px;background:rgba(0,123,131,.1)">ADMIN ONLY</span></div><div id="ij-ai-messages" role="log" aria-live="polite" style="height:260px;overflow:auto;margin:14px 0;padding:8px;border:1px solid var(--border,#ddd);border-radius:10px"><p style="color:var(--muted,#666)">Ask about website content or request supported changes. Routine content edits are saved automatically; public notices are shown for review first.</p></div><label for="ij-ai-input" style="display:block;font-weight:600;margin-bottom:6px">Message</label><textarea id="ij-ai-input" rows="3" maxlength="50000" placeholder="e.g. Show me the latest notices…" style="width:100%;box-sizing:border-box;padding:10px;border:1px solid var(--border,#ccc);border-radius:9px;background:var(--input-bg,#fff);color:inherit"></textarea><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:9px"><button id="ij-ai-send" type="button" class="btn">Send</button><span id="ij-ai-status" aria-live="polite" style="font-size:12px">Ready.</span></div><div id="ij-ai-confirm-area" style="margin-top:10px"></div><p style="font-size:11px;color:var(--muted,#666);margin-top:12px">Access is restricted by both Irmatics and Cloudflare to the verified administrator. Never share API keys or passwords in chat.</p>';
      dashboard.appendChild(card);
      el('ij-ai-send').addEventListener('click',send);
      el('ij-ai-input').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send();}});
      addMessage('model','Hello. I can review and manage supported Irmatics content. Routine changes are saved automatically; public notices need your review first.');
    }
    card.style.display='';
  }
  const priorShow=window.showPage;
  if(typeof priorShow==='function'&&!priorShow.__ijAdminAIWrapped){
    const wrapped=function(name){const result=priorShow.apply(this,arguments);if(name==='admin-dashboard')mount();return result;};
    wrapped.__ijAdminAIWrapped=true;window.showPage=wrapped;
  }
  if(typeof auth!=='undefined'&&auth?.onAuthStateChanged){auth.onAuthStateChanged(()=>{const card=el('ijmatics-admin-ai-card');if(card)card.style.display=isAdmin()?'':'none';});}
  window.ijmaticsMountAdminAI=mount;
})();

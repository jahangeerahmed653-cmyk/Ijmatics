/* Irmatics Jan AI — Gemini-backed, verified-admin only. */
(function(){
  'use strict';
  const AI_ENDPOINT = 'https://janaiworker-staging.jahangeerahmedu.workers.dev/chat';
  const ADMIN_EMAIL_AI = 'jahangeerahmedu@gmail.com';
  let history = [];
  let memories = [];
  let loadedUid = null;
  let pending = [];
  let busy = false;
  const isAdmin = () => typeof signedInUser !== 'undefined' && !!signedInUser &&
    signedInUser.emailVerified === true && String(signedInUser.email || '').toLowerCase() === ADMIN_EMAIL_AI;
  const el = id => document.getElementById(id);
  const activeUid = () => typeof signedInUser !== 'undefined' && signedInUser ? String(signedInUser.uid||'') : '';
  const storageKey = kind => 'ijmatics.janai.'+kind+'.v1.'+(activeUid()||'admin');
  function readStored(kind, fallback) {
    try { const value=JSON.parse(localStorage.getItem(storageKey(kind))||'null'); return value??fallback; }
    catch { return fallback; }
  }
  function persistState() {
    try {
      localStorage.setItem(storageKey('history'),JSON.stringify(history.slice(-40)));
      localStorage.setItem(storageKey('memories'),JSON.stringify(memories.slice(-30)));
    } catch(e) { status('Chat memory could not be saved in this browser.',true); }
  }
  function restoreConversation() {
    const uid=activeUid();
    if(!uid||loadedUid===uid)return;
    loadedUid=uid;
    history=readStored('history',[]);
    memories=readStored('memories',[]);
    if(!Array.isArray(history))history=[];
    if(!Array.isArray(memories))memories=[];
    const host=el('ij-ai-messages');
    if(host)host.replaceChildren();
    if(history.length) history.forEach(item=>{if(item&&['user','model'].includes(item.role)&&typeof item.text==='string')addMessage(item.role,item.text);});
    else addMessage('model','Hello. I can help with Ijmatics. When you explicitly ask me to add MCQs, I’ll save them directly as a secure unpublished test draft without asking for a second confirmation. Other protected changes may still require review.');
  }
  function isMemorySaveRequest(message) {
    return /^\s*(please\s+)?(remember|save|store|keep in mind|don.t forget)\b/i.test(message);
  }
  function saveRequestedMemory(message) {
    let target=message.replace(/^\s*(please\s+)?(remember|save|store|keep(?:\s+in\s+mind)?|don.t\s+forget)\s*(this|that|it)?\s*[:,-]?\s*/i,'').trim();
    if(!target || /^(this|that|it|for later|in memory|in mind|what i said earlier)$/i.test(target) || /^(what i said|the previous message|my last message)/i.test(target)) {
      target=[...history].reverse().find(item=>item.role==='user'&&item.text!==message)?.text||'';
    }
    if(!target)return {ok:false,reply:'What detail should I save? Send it in a message, then say “Remember this.”'};
    if(/\b(password|passcode|api[ -]?key|access token|secret key|private key|recovery code)\b/i.test(target))
      return {ok:false,reply:'I can’t store passwords, access keys, tokens, or other login secrets. I can remember non-sensitive project details and preferences.'};
    target=target.slice(0,1200);
    if(!memories.some(item=>item.text===target)) memories.push({text:target,savedAt:new Date().toISOString()});
    memories=memories.slice(-30);
    persistState();
    return {ok:true,reply:'Saved to JanAI memory in this browser. I’ll use it as context in future chats here.'};
  }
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
    const note=document.createElement('p'); note.textContent='Jan AI prepared '+pending.length+' change(s). Nothing has been saved yet. Review the assistant’s summary above, then confirm only if correct.';
    const btn=document.createElement('button'); btn.type='button'; btn.className='btn'; btn.textContent='Confirm Save'; btn.onclick=confirmPending;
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
    input.value=''; addMessage('user',message); history.push({role:'user',text:message}); persistState();
    if(isMemorySaveRequest(message)) {
      const saved=saveRequestedMemory(message);
      addMessage('model',saved.reply); history.push({role:'model',text:saved.reply}); persistState();
      status(saved.ok?'Memory saved.':'Ready.'); return;
    }
    if(/\b(what do you remember|show (my )?(saved )?memories|list (my )?memories)\b/i.test(message)) {
      const reply=memories.length?'Here are the details saved in this browser:'+String.fromCharCode(10)+memories.map((item,index)=>(index+1)+'. '+item.text).join(String.fromCharCode(10)):'I don’t have any saved JanAI memories in this browser yet.';
      addMessage('model',reply); history.push({role:'model',text:reply}); persistState(); status('Ready.'); return;
    }
    busy=true; const button=el('ij-ai-send'); if(button)button.disabled=true; status('Thinking…');
    try {
      const data=await request({message,history:history.slice(0,-1).slice(-10),memories:memories.slice(-20).map(item=>item.text)});
      const reply=String(data.reply||'No response returned.'); addMessage('model',reply); history.push({role:'model',text:reply}); persistState();
      if(Array.isArray(data.actions)&&data.actions.length) addMessage('model',data.actions.join('\n'));
      renderPending(data.pendingActions); status(data.pendingActions?.length?'Waiting for your confirmation.':'Ready.');
    } catch(e) { addMessage('model','Error: '+(e.message||'Unable to contact AI service.')); status('Request failed.',true); }
    finally {busy=false;if(button)button.disabled=false;}
  }
  async function confirmPending() {
    if(busy||!pending.length||!isAdmin())return;
    const approved=pending.slice(); busy=true; const button=el('ij-ai-confirm-area')?.querySelector('button'); if(button)button.disabled=true; status('Saving confirmed changes…');
    try {
      const data=await request({approveChanges:true,pendingActions:approved});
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
      card.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><div><h3 style="margin:0 0 4px">Jan AI Assistant</h3><small>Private assistant for the verified Irmatics administrator</small></div><span style="font-size:11px;padding:4px 8px;border-radius:20px;background:rgba(0,123,131,.1)">ADMIN ONLY</span></div><div id="ij-ai-messages" role="log" aria-live="polite" style="height:260px;overflow:auto;margin:14px 0;padding:8px;border:1px solid var(--border,#ddd);border-radius:10px"><p style="color:var(--muted,#666)">Ask about your website content or request changes. MCQs you ask me to add are saved directly as secure unpublished drafts; other protected changes may require confirmation.</p></div><label for="ij-ai-input" style="display:block;font-weight:600;margin-bottom:6px">Message</label><textarea id="ij-ai-input" rows="3" maxlength="6000" placeholder="e.g. Show me the latest notices…" style="width:100%;box-sizing:border-box;padding:10px;border:1px solid var(--border,#ccc);border-radius:9px;background:var(--input-bg,#fff);color:inherit"></textarea><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:9px"><button id="ij-ai-send" type="button" class="btn">Send</button><span id="ij-ai-status" aria-live="polite" style="font-size:12px">Ready.</span></div><div id="ij-ai-confirm-area" style="margin-top:10px"></div><p style="font-size:11px;color:var(--muted,#666);margin-top:12px">Access is restricted by both Irmatics and Cloudflare to the verified administrator. Never share API keys or passwords in chat.</p>';
      dashboard.appendChild(card);
      el('ij-ai-send').addEventListener('click',send);
      el('ij-ai-input').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send();}});
    }
    card.style.display='';
    restoreConversation();
  }
  const priorShow=window.showPage;
  if(typeof priorShow==='function'&&!priorShow.__ijAdminAIWrapped){
    const wrapped=function(name){const result=priorShow.apply(this,arguments);if(name==='admin-dashboard')mount();return result;};
    wrapped.__ijAdminAIWrapped=true;window.showPage=wrapped;
  }
  if(typeof auth!=='undefined'&&auth?.onAuthStateChanged){auth.onAuthStateChanged(()=>{const card=el('ijmatics-admin-ai-card');if(card)card.style.display=isAdmin()?'':'none';});}
  window.ijmaticsMountAdminAI=mount;
})();
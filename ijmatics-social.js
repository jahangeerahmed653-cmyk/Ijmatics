/* Ijmatics live batch chat. Firestore rules must authorize signed-in reads and writes. */
(function(){
 'use strict';
 let stopBatchChat=null, batchChatBound=false;
 const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function currentUser(){try{return typeof signedInUser!=='undefined'?signedInUser:null}catch(e){return null}}
 function dbRef(){try{return typeof db!=='undefined'?db:null}catch(e){return null}}
 function displayName(u){try{if(typeof s2!=='undefined'&&s2.profile&&s2.profile.publicName)return s2.profile.publicName}catch(e){}return u.displayName||((u.email||'').split('@')[0])||'Student'}
 function timeLabel(v){try{const d=v&&v.toDate?v.toDate():new Date(v);return isNaN(d)?'':d.toLocaleString([], {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}catch(e){return ''}}
 function host(){return document.getElementById('chat-messages')}
 function stop(){if(stopBatchChat){stopBatchChat();stopBatchChat=null}}
 function render(rows){
  const h=host();if(!h)return;
  if(!rows.length){h.innerHTML='<div class="empty">No messages yet. Start the conversation.</div>';return}
  const me=currentUser();
  h.innerHTML=rows.map(x=>{
   const mine=me&&x.uid===me.uid;
   return '<div class="msg '+(mine?'mine':'')+'"><div class="msg-author">'+esc(x.name||'Student')+'</div><div class="msg-bubble"><div style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(x.text)+'</div><div class="msg-time">'+esc(timeLabel(x.createdAt))+'</div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px"><button type="button" class="btn btn-secondary" style="font-size:10px;padding:4px 7px" data-chat-hide="'+esc(x.id)+'">Delete for me</button>'+(mine?'<button type="button" class="btn btn-secondary" style="font-size:10px;padding:4px 7px" data-chat-delete="'+esc(x.id)+'">Delete for everyone</button>':'')+'</div></div></div>';
  }).join('');
  h.scrollTop=h.scrollHeight;
 }
 function init(){
  const h=host(),form=document.getElementById('chat-form');if(!h||!form)return;
  const u=currentUser(),d=dbRef();
  if(!u||!d){h.innerHTML='<div class="empty">Please sign in to view the batch chat.</div>';return}
  stop();
  h.innerHTML='<div class="empty">Loading messages…</div>';
  stopBatchChat=d.collection('batchMessages').orderBy('createdAt','asc').limit(150).onSnapshot(snap=>{
   const rows=snap.docs.map(doc=>({id:doc.id,...doc.data()})).filter(x=>!(x.hiddenFor||[]).includes(u.uid));
   render(rows);
  },err=>{console.error('Batch chat listener:',err);h.innerHTML='<div class="empty">Chat could not load. Check Firestore permissions for batchMessages.</div>'});
  if(!batchChatBound){
   batchChatBound=true;
   form.addEventListener('submit',async e=>{
    e.preventDefault();const input=document.getElementById('chat-text'),text=input.value.trim(),user=currentUser(),dbx=dbRef();
    if(!user||!dbx){if(typeof toast==='function')toast('Please sign in first.');return}
    if(!text)return;if(text.length>2000){if(typeof toast==='function')toast('Messages must be 2,000 characters or fewer.');return}
    const btn=form.querySelector('button[type="submit"]');if(btn)btn.disabled=true;
    try{await dbx.collection('batchMessages').add({uid:user.uid,name:displayName(user),text,createdAt:firebase.firestore.FieldValue.serverTimestamp(),hiddenFor:[]});input.value='';}
    catch(err){console.error(err);if(typeof toast==='function')toast('Message not sent. Firestore chat rules may need updating.')}
    finally{if(btn)btn.disabled=false}
   });
   h.addEventListener('click',async e=>{
    const hide=e.target.closest('[data-chat-hide]'),del=e.target.closest('[data-chat-delete]');if(!hide&&!del)return;
    const id=(hide||del).getAttribute(hide?'data-chat-hide':'data-chat-delete'),user=currentUser(),dbx=dbRef();if(!user||!dbx)return;
    try{
     const ref=dbx.collection('batchMessages').doc(id),snap=await ref.get();if(!snap.exists)return;
     const data=snap.data();
     if(del){if(data.uid!==user.uid){if(typeof toast==='function')toast('Only the message author can delete it for everyone.');return}
      if(!confirm('Delete this message for everyone?'))return;await ref.delete();
     }else{await ref.update({hiddenFor:firebase.firestore.FieldValue.arrayUnion(user.uid)});}
    }catch(err){console.error(err);if(typeof toast==='function')toast('Could not delete this message. Check Firestore rules.')}
   });
  }
 }
 const priorShow=window.showPage;
 if(typeof priorShow==='function')window.showPage=function(name){priorShow.apply(this,arguments);if(name==='chat')init();else if(stopBatchChat)stop()};
 document.addEventListener('DOMContentLoaded',()=>{if(document.getElementById('page-chat')?.classList.contains('show'))init()});
 window.ijmaticsInitBatchChat=init;
})();
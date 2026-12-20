(function(){
'use strict';
const $=id=>document.getElementById(id);
const base=[['Biology',81],['Chemistry',45],['Physics',36],['English',9],['Logical Reasoning',9]];
const presets={pmdc:[15,70,15],balanced:[40,40,20],beginner:[60,30,10],challenger:[20,40,40]};
let pool=[],history={};
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function say(v){$('ijg-status').textContent=v;}
function activeBase(){const scope=$('ijg-scope').value;if(scope==='science')return base.filter(x=>['Biology','Chemistry','Physics'].includes(x[0]));if(scope==='biology'||scope==='chemistry'||scope==='physics')return base.filter(x=>x[0].toLowerCase()===scope);return base;}
function scaled(total){const chosen=activeBase(),sum=chosen.reduce((n,x)=>n+x[1],0);const a=chosen.map(x=>({name:x[0],raw:x[1]*total/sum,n:Math.floor(x[1]*total/sum)}));let rem=total-a.reduce((n,x)=>n+x.n,0);a.slice().sort((x,y)=>(y.raw-y.n)-(x.raw-x.n)).slice(0,rem).forEach(x=>x.n++);return a;}
function renderQuotas(){const total=Number($('ijg-count').value);const rows=scaled(total);$('ijg-quotas').innerHTML=rows.map(x=>'<div class="ijg-quota"><label>'+esc(x.name)+'</label><input type="number" min="0" max="'+total+'" data-quota="'+esc(x.name)+'" value="'+x.n+'"></div>').join('');summary();}
function quotaValues(){return [...document.querySelectorAll('[data-quota]')].map(x=>({name:x.dataset.quota,count:Math.max(0,Number(x.value)||0)}));}
function summary(){const total=Number($('ijg-count').value),q=quotaValues(),sum=q.reduce((n,x)=>n+x.count,0),d=['easy','medium','hard'].map(x=>Number($('ijg-'+x).value)||0),dt=d.reduce((a,b)=>a+b,0);$('ijg-difficulty-total').textContent='Difficulty total: '+dt+'%';$('ijg-summary').innerHTML='<b>'+total+' questions</b> · '+(Number($('ijg-duration').value)||0)+' minutes<br>'+q.map(x=>esc(x.name)+': '+x.count).join(' · ')+'<br>Difficulty: '+d.join('% / ')+'%';if(sum!==total)$('ijg-summary').innerHTML+='<p style="color:#c87916">Subject quotas currently total '+sum+'; adjust them to '+total+'.</p>';if(dt!==100)$('ijg-summary').innerHTML+='<p style="color:#c87916">Difficulty percentages must total 100%.</p>';}
function shuffle(a){const b=a.slice();for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]];}return b;}
function difficulty(q){const v=String(q.difficulty||q.level||'medium').toLowerCase();if(v.includes('easy')||v==='1')return'easy';if(v.includes('hard')||v==='3')return'hard';return'medium';}
function inScope(subject){const scope=$('ijg-scope').value,s=String(subject||'').toLowerCase();if(scope==='all')return true;if(scope==='science')return ['biology','chemistry','physics'].includes(s);return s===scope;}
async function loadPool(){
 if(typeof db==='undefined'||typeof signedInUser==='undefined'||!signedInUser)throw new Error('Sign in to Ijmatics before generating a practice test.');
 say('Loading published question bank…');
 const snap=await db.collection('tests').where('published','==',true).get();
 const docs=snap.docs.map(d=>({id:d.id,...d.data()})).filter(t=>inScope(t.subject));
 const out=[];
 for(const t of docs){
   let key=null;
   try{const kd=await db.collection('testKeys').doc(t.id).get();if(kd.exists)key=kd.data();}catch(e){}
   if(!key||!Array.isArray(key.answers)||key.answers.length!==(t.questions||[]).length)continue;
   (t.questions||[]).forEach((q,i)=>{
     if(!q||!q.question||!Array.isArray(q.options)||q.options.length!==4)return;
     const answer=Number(key.answers[i]);if(!Number.isInteger(answer)||answer<0||answer>3)return;
     out.push({id:t.id,subject:t.subject||'Other',chapter:t.chapter||'General',title:t.title||'Practice',question:q.question,options:q.options,answer,explanation:(key.explanations||[])[i]||'',difficulty:difficulty(q),index:i});
   });
 }
 pool=out;
 history={};
 try{
   const base=db.collection('users').doc(signedInUser.uid);
   const [attempts,latest]=await Promise.all([base.collection('attempts').get().catch(()=>({docs:[]})),base.collection('results').get()]);
   const attemptedTests=new Set(attempts.docs.map(d=>d.data().testId));
   const historyDocs=[...attempts.docs,...latest.docs.filter(d=>!attemptedTests.has(d.data().testId||d.id))];
   historyDocs.forEach(d=>{
     const h=d.data();
     if(h.generated&&Array.isArray(h.generatedSources)&&Array.isArray(h.generatedAnswers)&&Array.isArray(h.selected)){
       h.generatedSources.forEach((src,i)=>{
         if(!src||!src.testId||!Number.isInteger(Number(src.index)))return;
         const k=src.testId+':'+Number(src.index);
         (history[k]||(history[k]=[])).push({selected:Number(h.selected[i]),answer:Number(h.generatedAnswers[i])});
       });
     }else if(Array.isArray(h.selected)){
       history[d.id]=h;
     }
   });
 }catch(e){console.warn('Practice history could not be loaded.',e);}
 const weak={};
 for(const q of pool){
   const records=(history[q.id+':'+q.index]||[]);
   const h=history[q.id];
   if(h&&Array.isArray(h.selected)&&Number(h.selected[q.index])>=0)records.push({selected:Number(h.selected[q.index]),answer:Number(q.answer)});
   q.wasCorrect=records.some(x=>x.selected>=0&&x.selected===x.answer);
   q.wasMissed=records.some(x=>x.selected>=0&&x.selected!==x.answer);
   const topic=q.subject+'::'+q.chapter;
   if(!weak[topic])weak[topic]={attempted:0,correct:0};
   records.forEach(x=>{if(x.selected>=0){weak[topic].attempted++;if(x.selected===x.answer)weak[topic].correct++;}});
 }
 pool.forEach(q=>{const stat=weak[q.subject+'::'+q.chapter];q.topicAccuracy=stat&&stat.attempted?stat.correct/stat.attempted:null;});
 return out;
}
function weightedPick(items,count){
 let arr=items.slice();
 if($('ijg-skip').checked)arr=arr.filter(q=>!q.wasCorrect);
 arr=arr.map(q=>{
   let weight=1;
   if($('ijg-missed').checked&&q.wasMissed)weight+=5;
   if($('ijg-weak').checked&&q.topicAccuracy!==null)weight+=3*(1-q.topicAccuracy);
   return {...q,_weight:weight};
 });
 arr=shuffle(arr).sort((a,b)=>b._weight-a._weight);
 const byDiff={easy:[],medium:[],hard:[]};arr.forEach(q=>byDiff[q.difficulty].push(q));
 const pct=[Number($('ijg-easy').value),Number($('ijg-medium').value),Number($('ijg-hard').value)];
 const desired=pct.map(x=>Math.floor(count*x/100));let rem=count-desired.reduce((a,b)=>a+b,0);for(let i=0;i<rem;i++)desired[i%3]++;
 const chosen=[];['easy','medium','hard'].forEach((k,i)=>{chosen.push(...byDiff[k].slice(0,desired[i]));});
 if(chosen.length<count){const used=new Set(chosen.map(q=>q.id+':'+q.index));chosen.push(...arr.filter(q=>!used.has(q.id+':'+q.index)).slice(0,count-chosen.length));}
 return shuffle(chosen.slice(0,count));
}
async function generate(){
 const count=Number($('ijg-count').value),duration=Math.max(10,Math.min(240,Number($('ijg-duration').value)||180)),quotas=quotaValues(),sum=quotas.reduce((n,x)=>n+x.count,0),dp=['easy','medium','hard'].map(x=>Number($('ijg-'+x).value)||0);
 if(sum!==count){say('Subject quotas must total '+count+'.');return;}
 if(dp.reduce((a,b)=>a+b,0)!==100){say('Difficulty percentages must total 100%.');return;}
 const button=$('ijg-generate');button.disabled=true;
 try{
  if(!signedInUser)throw new Error('Sign in to Ijmatics before generating a practice test.');
  say('Building your practice test securely…');
  const idToken=await signedInUser.getIdToken(),response=await fetch('https://ijmatics-email-scheduler.jahangeerahmedu.workers.dev/api/student',{
   method:'POST',headers:{'Authorization':'Bearer '+idToken,'Content-Type':'application/json'},
   body:JSON.stringify({action:'createPractice',count,duration,quotas,difficulty:{easy:dp[0],medium:dp[1],hard:dp[2]},scope:$('ijg-scope').value,skipPreviouslyCorrect:$('ijg-skip').checked,prioritiseMissed:$('ijg-missed').checked,prioritiseWeak:$('ijg-weak').checked})
  });
  const payload=await response.json();if(!response.ok||!payload.ok)throw new Error(payload.error||'Could not generate practice test.');
  const p=payload.practice,test={id:'generated-'+p.sessionId,subject:p.subject,chapter:p.chapter,title:p.title,instructions:'Generated from published Ijmatics question banks. Your answers are checked securely by the server.',duration:p.duration,questions:p.questions};
  say('Generated '+p.questions.length+' questions. Opening your practice test…');
  if(typeof window.s1Open!=='function')throw new Error('The existing test runner is not available on this page.');
  window.s1Open({mode:'generated',test,index:0,previewKey:{answers:[],explanations:[]},sourceQuestions:p.sources,sessionId:p.sessionId});
 }catch(e){console.error(e);say(e.message||'Could not generate practice test.');}
 finally{button.disabled=false;}
}
document.addEventListener('DOMContentLoaded',()=>{
 if(!$('ijg-count'))return;
 renderQuotas();
 $('ijg-count').addEventListener('change',renderQuotas);
 $('ijg-quotas').addEventListener('input',summary);
 ['ijg-duration','ijg-easy','ijg-medium','ijg-hard'].forEach(id=>$(id).addEventListener('input',summary));
 $('ijg-scope').addEventListener('change',renderQuotas);
 document.querySelectorAll('[data-preset]').forEach(b=>b.addEventListener('click',()=>{presets[b.dataset.preset].forEach((v,i)=>$('ijg-'+['easy','medium','hard'][i]).value=v);summary();}));
 $('ijg-generate').addEventListener('click',generate);
});
})();
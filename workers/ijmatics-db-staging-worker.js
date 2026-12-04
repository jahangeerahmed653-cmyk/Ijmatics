const ADMIN_EMAIL = 'jahangeerahmedu@gmail.com';
const PUBLIC_COLLECTIONS = new Set(['notices','guidance','guidanceVideos','liveClasses','materials','pastPapers','subjects','chapters','flpGroups','flpItems','marathonItems']);
const STUDENT_WRITABLE_PROFILE_FIELDS = new Set(['publicName']);
const RESULT_FIELDS = new Set(['testId','testTitle','subject','chapter','score','total','selected','autoSubmitted','createdAt','answersReleased']);
function response(data,status=200,origin='') {
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin'};
  if(origin) Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization'});
  return new Response(JSON.stringify(data),{status,headers});
}
function allowedOrigin(origin) {
  try { const u=new URL(origin); return u.protocol==='https:' && (u.hostname==='ijmatics-staging.pages.dev' || u.hostname==='ijmatics-staging.geminilaunch.org' || /^[a-f0-9]{8,}\.ijmatics-staging\.pages\.dev$/.test(u.hostname)); } catch { return false; }
}
async function getIdentity(request,env) {
  const auth=request.headers.get('Authorization')||'';
  const token=auth.startsWith('Bearer ')?auth.slice(7):'';
  if(!token) throw Object.assign(new Error('Sign-in required.'),{status:401});
  const r=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(env.FIREBASE_WEB_API_KEY),{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token})
  });
  const data=await r.json().catch(()=>({}));
  if(!r.ok||!data.users?.[0]) throw Object.assign(new Error('Your sign-in session is invalid or expired.'),{status:401});
  const u=data.users[0];
  if(u.emailVerified!==true) throw Object.assign(new Error('Please verify your email before using Ijmatics.'),{status:403});
  return {uid:u.localId,email:String(u.email||'').toLowerCase(),admin:String(u.email||'').toLowerCase()===String(env.ADMIN_EMAIL||ADMIN_EMAIL).toLowerCase()};
}
function cleanPath(value) {
  const p=String(value||'').replace(/^\/+|\/+$/g,'');
  const parts=p.split('/');
  if(!p||parts.length%2!==0||parts.some(x=>!x||x==='.'||x==='..'||x.length>180)) throw new Error('Invalid document path.');
  if(parts.length>8) throw new Error('Document path is too deep.');
  return {path:p,parts,collection:parts[parts.length-2],id:parts[parts.length-1],parent:parts.slice(0,-1).join('/')};
}
function cleanCollection(value) {
  const p=String(value||'').replace(/^\/+|\/+$/g,'');
  const parts=p.split('/');
  if(!p||parts.length%2!==1||parts.some(x=>!x||x==='.'||x==='..'||x.length>180)||parts.length>7) throw new Error('Invalid collection path.');
  return {path:p,parts,collection:parts[parts.length-1],parent:parts.slice(0,-1).join('/')};
}
function parseDoc(row) { return {id:row.document_id,...JSON.parse(row.data_json)}; }
async function fetchDoc(env,path) {
  return env.DB.prepare('SELECT path,collection,document_id,parent_path,data_json,created_at,updated_at FROM documents WHERE path=?').bind(path).first();
}
async function fetchCollection(env,path,limit=500) {
  const c=cleanCollection(path);
  const safeLimit=Math.max(1,Math.min(500,Number(limit)||500));
  const rows=await env.DB.prepare('SELECT path,collection,document_id,parent_path,data_json,created_at,updated_at FROM documents WHERE parent_path=? ORDER BY updated_at DESC LIMIT ?').bind(c.path,safeLimit).all();
  return (rows.results||[]).map(r=>({path:r.path,data:parseDoc(r),updatedAt:r.updated_at}));
}
async function isReleased(env,uid,id,kind) {
  const col=kind==='challenge'?'challenges':'tests';
  const key=await fetchDoc(env,col+'/'+id);
  if(!key) return false;
  const data=JSON.parse(key.data_json);
  if(data.answersReleased===true) return true;
  if(data.release==='immediate') {
    const result=await fetchDoc(env,'users/'+uid+'/'+(kind==='challenge'?'challengeResults':'results')+'/'+id);
    return !!result;
  }
  return false;
}
function isOwnUserPath(parts,uid) { return parts[0]==='users'&&parts[1]===uid; }
async function authorizeRead(env,identity,path,doc) {
  if(identity.admin) return true;
  const p=path.split('/');
  const top=p[0];
  if(top==='users') return isOwnUserPath(p,identity.uid) && (p.length===2 || (p.length===4 && ['results','challengeResults'].includes(p[2])));
  if(top==='tests') return !!doc&&doc.published===true;
  if(top==='challenges') return !!doc&&doc.published===true;
  if(top==='testKeys') return await isReleased(env,identity.uid,p[1],'test');
  if(top==='challengeKeys') return await isReleased(env,identity.uid,p[1],'challenge');
  if(PUBLIC_COLLECTIONS.has(top)) return !doc||doc.published!==false;
  if(top==='discussions'||top==='reports') return top==='discussions';
  return false;
}
function validateStudentWrite(identity,path,data,mode,existing) {
  const p=path.split('/');
  if(p[0]==='users'&&p[1]===identity.uid&&p.length===2) {
    const keys=Object.keys(data||{});
    const initial=(!existing&&(mode==='create'||mode==='put')&&keys.every(k=>['email','displayName','createdAt'].includes(k))&&(!data.email||String(data.email).toLowerCase()===identity.email));
    const profileUpdate=(mode==='patch'||mode==='put')&&keys.length>0&&keys.every(k=>STUDENT_WRITABLE_PROFILE_FIELDS.has(k));
    if(!initial&&!profileUpdate) throw new Error('Students may create their own basic profile and later update only their public display name.');
    return;
  }
  if(p[0]==='users'&&p[1]===identity.uid&&p.length===4&&p[2]==='results') {
    if(mode!=='create'&&mode!=='put') throw new Error('Student results cannot be edited or deleted.');
    if(Object.keys(data||{}).some(k=>!RESULT_FIELDS.has(k))) throw new Error('Unsupported result field.');
    if(typeof data.testId!=='string'||!data.testId) throw new Error('Missing test ID.');
    if(!Array.isArray(data.selected)||data.selected.length<1||data.selected.length>500) throw new Error('Invalid submitted answers.');
    if(data.selected.some(x=>!Number.isInteger(Number(x))||Number(x)<-1||Number(x)>3)) throw new Error('One or more submitted answers are invalid.');
    return;
  }
  if(p[0]==='users'&&p[1]===identity.uid&&p.length===4&&p[2]==='challengeResults') {
    if(mode!=='create'&&mode!=='put') throw new Error('Challenge results cannot be edited or deleted.');
    return;
  }
  if(p[0]==='discussions'&&p.length===2) {
    if(mode==='create'&&data.authorUid===identity.uid) return;
    if((mode==='patch'||mode==='put'||mode==='delete')&&existing&&existing.authorUid===identity.uid&&(!data.authorUid||data.authorUid===identity.uid)) return;
  }
  if(p[0]==='discussions'&&p.length===4&&p[2]==='replies') {
    if(mode==='create'&&data.authorUid===identity.uid) return;
    if((mode==='patch'||mode==='put'||mode==='delete')&&existing&&existing.authorUid===identity.uid&&(!data.authorUid||data.authorUid===identity.uid)) return;
  }
  if(p[0]==='reports'&&p.length===2&&mode==='create'&&data.reporterUid===identity.uid) return;
  throw new Error('You do not have permission to perform this operation.');
}
async function checkAccess(env,identity,path,mode,data) {
  if(identity.admin) return;
  if(mode==='read') {
    const p=path.split('/');
    if(p.length%2===0) {
      const row=await fetchDoc(env,path);
      const doc=row?JSON.parse(row.data_json):null;
      if(!await authorizeRead(env,identity,path,doc)) throw new Error('You do not have permission to read this record.');
      return;
    }
    const c=cleanCollection(path);
    if(c.collection==='results'||c.collection==='challengeResults') {
      if(c.parts[0]!=='users'||c.parts[1]!==identity.uid) throw new Error('You may read only your own results.');
      return;
    }
    if(c.parts[0]==='users') {
      if(c.parts[1]!==identity.uid || c.parts.length!==3 || !['results','challengeResults'].includes(c.collection)) throw new Error('You may read only your own profile and results.');
      return;
    }
    if(c.collection==='testKeys'||c.collection==='challengeKeys') throw new Error('Private answer keys are not available as a collection.');
    if(c.parts[0]==='discussions') return;
    if(!PUBLIC_COLLECTIONS.has(c.collection)&&!['tests','challenges'].includes(c.collection)) throw new Error('You do not have permission to list this collection.');
    return;
  }
  const current=await fetchDoc(env,path);
  const existing=current?JSON.parse(current.data_json):null;
  validateStudentWrite(identity,path,data,mode,existing);
}
async function prepareStudentResult(env,identity,path,data) {
  const p=path.split('/');
  if(p[0]!=='users'||p[1]!==identity.uid||p[2]!=='results') return data;
  const testId=String(data.testId||p[3]||'');
  const testRow=await fetchDoc(env,'tests/'+testId);
  const keyRow=await fetchDoc(env,'testKeys/'+testId);
  if(!testRow||!keyRow) throw new Error('This test has no secure answer key. The result cannot be accepted.');
  const test=JSON.parse(testRow.data_json);
  const key=JSON.parse(keyRow.data_json);
  if(test.secured!==true||test.published!==true) throw new Error('Only published secure tests can accept student attempts.');
  const questions=Array.isArray(test.questions)?test.questions:[];
  const answers=Array.isArray(key.answers)?key.answers:[];
  if(!questions.length||answers.length!==questions.length||data.selected.length!==questions.length) throw new Error('Submitted answers do not match this test.');
  let score=0;
  data.selected.forEach((choice,i)=>{if(Number(choice)===Number(answers[i]))score++;});
  const {score:clientScore,total:clientTotal,percentage:clientPercentage,...safeData}=data;
  const reveal=test.release!=='manual'||test.answersReleased===true;
  return {...safeData,testId,total:questions.length,...(reveal?{score,percentage:Math.round(score/questions.length*1000)/10}:{})};
}
async function saveDoc(env,path,data,mode,expectedUpdatedAt=null) {
  const c=cleanPath(path);
  const now=new Date().toISOString();
  const existing=await fetchDoc(env,path);
  if(expectedUpdatedAt&&existing?.updated_at!==expectedUpdatedAt) throw new Error('This record changed after the review was prepared. Please reload it and prepare the change again.');
  let value=data||{};
  if(mode==='patch'&&existing) {
    value={...JSON.parse(existing.data_json),...value};
  }
  if(mode==='create'&&existing) throw new Error('Record already exists.');
  const json=JSON.stringify(value);
  if(json.length>800000) throw new Error('Record is too large.');
  await env.DB.prepare('INSERT INTO documents(path,collection,document_id,parent_path,data_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(path) DO UPDATE SET data_json=excluded.data_json,updated_at=excluded.updated_at')
    .bind(path,c.collection,c.id,c.parent,json,existing?.created_at||now,now).run();
  return {id:c.id,...value};
}
async function handle(request,env) {
  const origin=request.headers.get('Origin')||'';
  if(request.method==='OPTIONS') return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':allowedOrigin(origin)?origin:'null','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization','Vary':'Origin'}});
  if(!allowedOrigin(origin)) return response({error:'Origin not allowed.'},403);
  if(request.method!=='POST') return response({error:'Use POST.'},405,origin);
  const identity=await getIdentity(request,env);
  const body=await request.json();
  if(!body||typeof body!=='object'||Array.isArray(body)) throw new Error('Invalid request.');
  const op=String(body.op||'');
  if(op==='get') {
    const {path}=cleanPath(body.path);
    await checkAccess(env,identity,path,'read');
    const row=await fetchDoc(env,path);
    if(!row) return response({exists:false,doc:null},200,origin);
    const data=parseDoc(row);
    if(!identity.admin&&path.startsWith('tests/')) {
      data.questions=(data.questions||[]).map(q=>({question:q.question,options:q.options,topic:q.topic||'',difficulty:q.difficulty||''}));
    }
    return response({exists:true,doc:data,updatedAt:row.updated_at},200,origin);
  }
  if(op==='list') {
    const c=cleanCollection(body.path);
    await checkAccess(env,identity,c.path,'read');
    let rows=await fetchCollection(env,c.path,body.limit);
    if(!identity.admin&&c.collection==='tests') rows=rows.filter(x=>x.data.published===true);
    if(!identity.admin&&c.collection==='challenges') rows=rows.filter(x=>x.data.published===true);
    if(!identity.admin&&['tests','challenges'].includes(c.collection)) rows=rows.map(x=>({...x,data:{...x.data,questions:(x.data.questions||[]).map(q=>({question:q?.question||'',options:Array.isArray(q?.options)?q.options:[],topic:q?.topic||'',difficulty:q?.difficulty||''}))}}));
    return response({docs:rows.map(x=>({id:x.data.id,data:x.data,updatedAt:x.updatedAt}))},200,origin);
  }
  if(op==='analytics') {
    if(!identity.admin) throw new Error('Only administrators can view aggregate performance analytics.');
    const rows=await env.DB.prepare("SELECT data_json FROM documents WHERE collection='results' ORDER BY updated_at DESC LIMIT 5000").all();
    const records=(rows.results||[]).map(r=>{try{return JSON.parse(r.data_json)||{};}catch{return {};}}); 
    const scored=records.filter(x=>Number.isFinite(Number(x.score))&&Number(x.total)>0);
    const summarize=(items,keyFn)=>{
      const map=new Map();
      for(const row of items){
        const key=String(keyFn(row)||'Unspecified');
        const v=map.get(key)||{name:key,attempts:0,scoreSum:0,totalSum:0};
        v.attempts++;v.scoreSum+=Number(row.score);v.totalSum+=Number(row.total);map.set(key,v);
      }
      return [...map.values()].map(v=>({name:v.name,attempts:v.attempts,averagePercent:v.totalSum?Math.round(v.scoreSum/v.totalSum*1000)/10:null,averageMarks:v.attempts?Math.round(v.scoreSum/v.attempts*10)/10:null})).sort((a,b)=>b.attempts-a.attempts).slice(0,20);
    };
    const scoreSum=scored.reduce((n,x)=>n+Number(x.score),0),totalSum=scored.reduce((n,x)=>n+Number(x.total),0);
    return response({privacy:'Aggregate statistics only. No student identifiers or individual records are returned.',totalAttempts:records.length,scoredAttempts:scored.length,awaitingAnswerRelease:records.length-scored.length,overallAveragePercent:totalSum?Math.round(scoreSum/totalSum*1000)/10:null,bySubject:summarize(scored,x=>x.subject),byChapter:summarize(scored,x=>(x.subject||'')+' — '+(x.chapter||'Unspecified')),byTest:summarize(scored,x=>x.testTitle||x.testId||'Untitled test')},200,origin);
  }
  if(op==='group') {
    const group=String(body.collection||'');
    if(!['results','challengeResults'].includes(group)) throw new Error('Unsupported collection group.');
    if(!identity.admin) throw new Error('Only administrators can use collection-group queries.');
    const rows=await env.DB.prepare('SELECT path,collection,document_id,parent_path,data_json,updated_at FROM documents WHERE collection=? ORDER BY updated_at DESC LIMIT 5000').bind(group).all();
    return response({docs:(rows.results||[]).map(r=>({id:r.document_id,path:r.path,data:parseDoc(r),updatedAt:r.updated_at}))},200,origin);
  }
  if(op==='batch') {
    if(!Array.isArray(body.actions)||!body.actions.length||body.actions.length>100) throw new Error('Invalid batch.');
    const statements=[];
    for(const a of body.actions) {
      const path=cleanPath(a.path).path;
      const mode=String(a.mode||'');
      if(!['create','put','patch','delete'].includes(mode)) throw new Error('Unsupported batch action.');
      await checkAccess(env,identity,path,mode,a.data||{});
      if(mode==='delete') statements.push(env.DB.prepare('DELETE FROM documents WHERE path=?').bind(path));
      else {
        const c=cleanPath(path),existing=await fetchDoc(env,path);
        let value=a.data||{};
        if(mode==='patch') { if(!existing) throw new Error('Record not found.'); value={...JSON.parse(existing.data_json),...value}; }
        if(mode==='create'&&existing) throw new Error('Record already exists.');
        const now=new Date().toISOString();
        statements.push(env.DB.prepare('INSERT INTO documents(path,collection,document_id,parent_path,data_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(path) DO UPDATE SET data_json=excluded.data_json,updated_at=excluded.updated_at')
          .bind(path,c.collection,c.id,c.parent,JSON.stringify(value),existing?.created_at||now,now));
      }
    }
    await env.DB.batch(statements);
    return response({ok:true},200,origin);
  }
  if(['create','put','patch','delete'].includes(op)) {
    const {path}=cleanPath(body.path);
    const mode=op;
    await checkAccess(env,identity,path,mode,body.data||{});
    if(mode==='delete') {
      const current=await fetchDoc(env,path);
      if(body.expectedUpdatedAt&&current?.updated_at!==body.expectedUpdatedAt) throw new Error('This record changed after the review was prepared. Reload it and prepare deletion again.');
      await env.DB.prepare('DELETE FROM documents WHERE path=?').bind(path).run();
      return response({ok:true},200,origin);
    }
    let data=body.data||{};
    if(!identity.admin) data=await prepareStudentResult(env,identity,path,data);
    const doc=await saveDoc(env,path,data,mode,body.expectedUpdatedAt||null);
    return response({ok:true,doc},200,origin);
  }
  throw new Error('Unsupported operation.');
}
export default {async fetch(request,env) {
  try { return await handle(request,env); }
  catch(e) { return response({error:e.message||'Request failed.'},e.status||400,request.headers.get('Origin')||''); }
}};

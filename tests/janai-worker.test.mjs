import test from "node:test";
import assert from "node:assert/strict";

const worker = (await import("../janaiworker.js")).default;
const originalFetch = globalThis.fetch;
const env = {
  SITE_ORIGIN: "https://staging.example.test",
  FIREBASE_WEB_API_KEY: "test-web-key",
  FIREBASE_PROJECT_ID: "ijmatics",
  ADMIN_EMAIL: "admin@example.test",
  GEMINI_API_KEY: "test-gemini-secret"
};

function response(data, status=200) {
  return new Response(JSON.stringify(data), {status, headers: {"Content-Type":"application/json"}});
}
function authResponse() {
  return response({users:[{localId:"verified-admin-uid",email:"admin@example.test",emailVerified:true}]});
}
function request(body) {
  return new Request("https://janaiworker-stage.example.test/chat", {
    method:"POST",
    headers:{
      Origin:env.SITE_ORIGIN,
      Authorization:"Bearer firebase-id-token",
      "Content-Type":"application/json"
    },
    body:JSON.stringify(body)
  });
}
function harness(modelParts) {
  const documents = new Map();
  const calls = [];
  globalThis.fetch = async (input, init={}) => {
    const url = new URL(String(input));
    const method = init.method || "GET";
    calls.push({url:url.toString(),method,body:init.body?JSON.parse(init.body):null});
    if(url.hostname==="identitytoolkit.googleapis.com") return authResponse();
    if(url.hostname==="generativelanguage.googleapis.com") {
      const parts=modelParts.shift();
      if(!parts) throw new Error("Unexpected extra model request.");
      return response({candidates:[{content:{parts}}]});
    }
    if(url.hostname==="firestore.googleapis.com") {
      const marker="/documents/";
      const path=url.pathname.slice(url.pathname.indexOf(marker)+marker.length);
      if(method==="GET") {
        const doc=documents.get(path);
        if(!doc) return response({error:{message:"NOT_FOUND: Document not found."}},404);
        return response(doc);
      }
      if(method==="POST") {
        const id=path==="tests"?"test-draft-1":url.searchParams.get("documentId");
        const docPath=path==="tests"?"tests/"+id:"testKeys/"+id;
        const doc={name:"projects/ijmatics/databases/(default)/documents/"+docPath,fields:JSON.parse(init.body).fields};
        documents.set(docPath,doc);
        return response(doc);
      }
      if(method==="PATCH") {
        const prior=documents.get(path);
        const expected=url.searchParams.get("currentDocument.updateTime");
        if(expected&&prior?.updateTime!==expected) return response({error:{message:"FAILED_PRECONDITION: document version changed"}},400);
        const doc={name:"projects/ijmatics/databases/(default)/documents/"+path,updateTime:prior?.updateTime||"2026-12-04T10:00:01Z",fields:{...(prior?.fields||{}),...JSON.parse(init.body).fields}};
        documents.set(path,doc);
        return response(doc);
      }
      if(method==="DELETE") {
        const expected=url.searchParams.get("currentDocument.updateTime");
        if(expected&&documents.get(path)?.updateTime!==expected) return response({error:{message:"FAILED_PRECONDITION: document version changed"}},400);
        documents.delete(path); return response({});
      }
    }
    throw new Error("Unexpected mocked request: "+method+" "+url.toString());
  };
  return {documents,calls};
}
async function call(body) {
  const result=await worker.fetch(request(body),env);
  return {status:result.status,data:await result.json()};
}
test.afterEach(()=>{globalThis.fetch=originalFetch;});

test("refuses Firestore access when the Firebase project ID is missing", async()=>{
  const h=harness([
    [{functionCall:{name:"list_site_records",args:{collection:"notices",limit:5}}}],
    [{text:"The Firebase project is not configured."}]
  ]);
  const isolatedEnv={...env}; delete isolatedEnv.FIREBASE_PROJECT_ID;
  const result=await worker.fetch(request({message:"Show notices",history:[]}),isolatedEnv);
  assert.equal(result.status,200);
  assert.equal(h.calls.some(x=>x.url.includes("firestore.googleapis.com")),false);
});

test("secure test writes questions publicly and answer keys privately", async()=>{
  const h=harness([
    [{functionCall:{name:"create_secure_test",args:{data:{
      subject:"Physics",chapter:"AC Circuit",title:"AC practice",
      duration:30,release:"manual",
      questions:[{question:"In a pure resistor, current and voltage are?",options:["In phase","Opposite phase","90° apart","Unrelated"]}],
      answers:[0],explanations:["In a pure resistor, current and voltage are in phase."]
    }}}}],
    [{text:"Saved as a secure unpublished draft."}]
  ]);
  const result=await call({message:"Create this test",history:[]});
  assert.equal(result.status,200);
  assert.equal(result.data.actions.length,1);
  const publicDoc=h.documents.get("tests/test-draft-1");
  const privateDoc=h.documents.get("testKeys/test-draft-1");
  assert.ok(publicDoc);
  assert.ok(privateDoc);
  assert.equal(publicDoc.fields.published.booleanValue,false);
  assert.equal(publicDoc.fields.chapter.stringValue,"Alternating Current");
  assert.equal(publicDoc.fields.questions.arrayValue.values[0].mapValue.fields.answer,undefined);
  assert.equal(publicDoc.fields.questions.arrayValue.values[0].mapValue.fields.explanation,undefined);
  assert.ok(privateDoc.fields.answers);
  assert.ok(privateDoc.fields.explanations);
});

test("rolls back the public test draft if the private answer key write fails", async()=>{
  const h=harness([
    [{functionCall:{name:"create_secure_test",args:{data:{
      subject:"Biology",chapter:"Genetics",title:"Genetics draft",
      questions:[{question:"A gene is?",options:["A DNA segment","A cell","A tissue","An organ"]}],
      answers:[0],explanations:["A gene is a segment of DNA carrying hereditary information."]
    }}}}],
    [{text:"The draft could not be saved because its private answer key failed."}]
  ]);
  const mockFetch=globalThis.fetch;
  globalThis.fetch=async(input,init={})=>{
    const url=new URL(String(input));
    if(url.hostname==="firestore.googleapis.com"&&(init.method||"GET")==="POST"&&url.pathname.endsWith("/documents/testKeys")) {
      return response({error:{message:"PERMISSION_DENIED: testKeys write blocked"}},403);
    }
    return mockFetch(input,init);
  };
  const result=await call({message:"Create a secure Biology test",history:[]});
  assert.equal(result.status,200);
  assert.equal(h.documents.has("tests/test-draft-1"),false);
  assert.equal(h.documents.size,0);
});

test("stores a complete 50-question chapter batch with matching private answers and explanations", async()=>{
  const questions=Array.from({length:50},(_,i)=>({
    question:"Question "+(i+1)+"?",
    options:["Option A","Option B","Option C","Option D"]
  }));
  const answers=Array.from({length:50},(_,i)=>i%4);
  const explanations=Array.from({length:50},(_,i)=>"Explanation for question "+(i+1)+".");
  const h=harness([
    [{functionCall:{name:"create_secure_test",args:{data:{
      subject:"Physics",chapter:"Alternating Current",title:"AC 50 MCQ batch",
      duration:50,release:"manual",questions,answers,explanations
    }}}}],
    [{text:"Saved all 50 MCQs in the correct chapter as a secure draft."}]
  ]);
  const result=await call({message:"Create a 50-question AC Circuit test",history:[]});
  assert.equal(result.status,200);
  assert.equal(h.documents.get("tests/test-draft-1").fields.questions.arrayValue.values.length,50);
  assert.equal(h.documents.get("testKeys/test-draft-1").fields.answers.arrayValue.values.length,50);
  assert.equal(h.documents.get("testKeys/test-draft-1").fields.explanations.arrayValue.values.length,50);
});

test("rejects a chapter that is not in the live Ijmatics chapter list", async()=>{
  const h=harness([
    [{functionCall:{name:"create_secure_test",args:{data:{
      subject:"Physics",chapter:"Invented Chapter",title:"Bad test",
      questions:[{question:"Q",options:["A","B","C","D"]}],answers:[0],explanations:["Because."]
    }}}}],
    [{text:"Please choose an existing Ijmatics chapter."}]
  ]);
  const result=await call({message:"Create a test",history:[]});
  assert.equal(result.status,200);
  assert.equal(h.documents.size,0);
  assert.equal(result.data.actions.length,0);
});

test("deletes only one allowed record after an explicit signed confirmation", async()=>{
  const h=harness([
    [{functionCall:{name:"delete_site_record",args:{collection:"notices",documentId:"notice-old-1"}}}],
    [{text:"I will not delete it without your clear instruction."}],
    [{functionCall:{name:"delete_site_record",args:{collection:"notices",documentId:"notice-old-1"}}}],
    [{text:"I prepared this notice for deletion review."}]
  ]);
  h.documents.set("notices/notice-old-1",{
    name:"projects/ijmatics/databases/(default)/documents/notices/notice-old-1",
    updateTime:"2026-12-04T10:00:00Z",fields:{title:{stringValue:"Old notice"},body:{stringValue:"Expired schedule"}}
  });

  const denied=await call({message:"Do not delete the old notice",history:[]});
  assert.equal(denied.status,200);
  assert.equal(denied.data.pendingActions.length,0);
  assert.ok(h.documents.has("notices/notice-old-1"));

  const prepared=await call({message:"Delete the old notice",history:[]});
  assert.equal(prepared.status,200);
  assert.equal(prepared.data.pendingActions.length,1);
  assert.ok(h.documents.has("notices/notice-old-1"));
  const token=prepared.data.pendingActions[0].approvalToken;
  assert.equal(prepared.data.pendingActions[0].preview.operation,"Delete");
  assert.equal(prepared.data.pendingActions[0].preview.record.title,"Old notice");

  const forged=await call({approveChanges:true,pendingActions:[{name:"delete_site_record",args:{collection:"notices",documentId:"notice-old-1"}}]});
  assert.equal(forged.status,400);
  assert.ok(h.documents.has("notices/notice-old-1"));

  const confirmed=await call({approveChanges:true,approvalToken:token});
  assert.equal(confirmed.status,200);
  assert.equal(h.documents.has("notices/notice-old-1"),false);
  assert.match(confirmed.data.actions[0],/Deleted notices record/);
  const deleteCall=h.calls.find(x=>x.method==="DELETE"&&x.url.includes("notices/notice-old-1"));
  assert.equal(new URL(deleteCall.url).searchParams.get("currentDocument.updateTime"),"2026-12-04T10:00:00Z");
});

test("refuses deletion of tests even when the model requests it", async()=>{
  const h=harness([
    [{functionCall:{name:"delete_site_record",args:{collection:"tests",documentId:"test-1"}}}],
    [{text:"Tests cannot be deleted by JanAI."}]
  ]);
  h.documents.set("tests/test-1",{name:"projects/ijmatics/databases/(default)/documents/tests/test-1",fields:{title:{stringValue:"Protected test"}}});
  const result=await call({message:"Delete this test",history:[]});
  assert.equal(result.status,200);
  assert.equal(result.data.pendingActions.length,0);
  assert.ok(h.documents.has("tests/test-1"));
});

test("publishes only a verified secure draft after an explicit instruction", async()=>{
  const h=harness([
    [{functionCall:{name:"publish_secure_test",args:{documentId:"test-draft-2"}}}],
    [{text:"I will only publish when you explicitly ask."}],
    [{functionCall:{name:"publish_secure_test",args:{documentId:"test-draft-2"}}}],
    [{text:"The secure test is now published."}]
  ]);
  const testPath="projects/ijmatics/databases/(default)/documents/tests/test-draft-2";
  const keyPath="projects/ijmatics/databases/(default)/documents/testKeys/test-draft-2";
  h.documents.set("tests/test-draft-2",{name:testPath,fields:{
    subject:{stringValue:"Physics"},chapter:{stringValue:"Alternating Current"},title:{stringValue:"AC test"},
    secured:{booleanValue:true},published:{booleanValue:false},
    questions:{arrayValue:{values:[{mapValue:{fields:{
      question:{stringValue:"Question?"},options:{arrayValue:{values:["A","B","C","D"].map(stringValue=>({stringValue}))}}
    }}}]}}
  }});
  h.documents.set("testKeys/test-draft-2",{name:keyPath,fields:{
    answers:{arrayValue:{values:[{integerValue:"0"}]}},
    explanations:{arrayValue:{values:[{stringValue:"Because this is the correct option."}]}}
  }});

  const denied=await call({message:"Do not publish the AC test",history:[]});
  assert.equal(denied.status,200);
  assert.equal(h.documents.get("tests/test-draft-2").fields.published.booleanValue,false);

  const published=await call({message:"Publish the AC test to students",history:[]});
  assert.equal(published.status,200);
  assert.equal(h.documents.get("tests/test-draft-2").fields.published.booleanValue,true);
  assert.match(published.data.actions[0],/Published secure test/);
  const modelCalls=h.calls.filter(x=>x.url.includes("generativelanguage.googleapis.com"));
  const functionResponse=modelCalls[3].body.contents.find(x=>x.role==="function");
  assert.match(functionResponse.parts[0].functionResponse.response.summary,/secure test is now published/);
});

test("does not treat how-to questions as publish or delete commands", async()=>{
  const publishHarness=harness([
    [{functionCall:{name:"publish_secure_test",args:{documentId:"test-help"}}}],
    [{text:"I can explain how to publish, but I will not publish from a how-to question."}]
  ]);
  publishHarness.documents.set("tests/test-help",{name:"projects/ijmatics/databases/(default)/documents/tests/test-help",fields:{
    subject:{stringValue:"Physics"},chapter:{stringValue:"Alternating Current"},secured:{booleanValue:true},published:{booleanValue:false}
  }});
  const publishResult=await call({message:"How do I publish a test?",history:[]});
  assert.equal(publishResult.status,200);
  assert.equal(publishHarness.documents.get("tests/test-help").fields.published.booleanValue,false);
  assert.equal(publishResult.data.actions.length,0);

  const deleteHarness=harness([
    [{functionCall:{name:"delete_site_record",args:{collection:"notices",documentId:"notice-help"}}}],
    [{text:"I can explain how to delete a notice, but I will not prepare a deletion from a how-to question."}]
  ]);
  deleteHarness.documents.set("notices/notice-help",{name:"projects/ijmatics/databases/(default)/documents/notices/notice-help",updateTime:"2026-12-04T10:00:00Z",fields:{title:{stringValue:"Help notice"}}});
  const deleteResult=await call({message:"How do I delete a notice?",history:[]});
  assert.equal(deleteResult.status,200);
  assert.equal(deleteResult.data.pendingActions.length,0);
  assert.ok(deleteHarness.documents.has("notices/notice-help"));
});

test("notice update review shows current and proposed fields and rejects stale versions", async()=>{
  const h=harness([
    [{functionCall:{name:"update_site_record",args:{collection:"notices",documentId:"notice-2",data:{title:"Revised notice"}}}}],
    [{text:"I prepared the notice update for review."}]
  ]);
  h.documents.set("notices/notice-2",{name:"projects/ijmatics/databases/(default)/documents/notices/notice-2",updateTime:"2026-12-04T10:00:00Z",fields:{
    title:{stringValue:"Original notice"},body:{stringValue:"Original body"}
  }});
  const prepared=await call({message:"Update notice notice-2 title to Revised notice",history:[]});
  assert.equal(prepared.status,200);
  const preview=prepared.data.pendingActions[0].preview;
  assert.equal(preview.currentRecord.title,"Original notice");
  assert.equal(preview.proposedFields.title,"Revised notice");
  assert.equal(prepared.data.pendingActions[0].approvalToken.split(".").length,2);

  h.documents.get("notices/notice-2").updateTime="2026-12-04T10:01:00Z";
  const confirmed=await call({approveChanges:true,approvalToken:prepared.data.pendingActions[0].approvalToken});
  assert.equal(confirmed.status,400);
  assert.equal(h.documents.get("notices/notice-2").fields.title.stringValue,"Original notice");
});

test("notice updates use an atomic Firestore version precondition", async()=>{
  const h=harness([
    [{functionCall:{name:"update_site_record",args:{collection:"notices",documentId:"notice-atomic",data:{title:"Updated safely"}}}}],
    [{text:"Prepared the notice update."}]
  ]);
  h.documents.set("notices/notice-atomic",{name:"projects/ijmatics/databases/(default)/documents/notices/notice-atomic",updateTime:"2026-12-04T10:00:00Z",fields:{
    title:{stringValue:"Original title"},body:{stringValue:"Notice body"}
  }});
  const prepared=await call({message:"Update notice notice-atomic title to Updated safely",history:[]});
  const confirmed=await call({approveChanges:true,approvalToken:prepared.data.pendingActions[0].approvalToken});
  assert.equal(confirmed.status,200);
  const patch=h.calls.find(x=>x.method==="PATCH"&&x.url.includes("notices/notice-atomic"));
  assert.equal(new URL(patch.url).searchParams.get("currentDocument.updateTime"),"2026-12-04T10:00:00Z");
  assert.equal(h.documents.get("notices/notice-atomic").fields.title.stringValue,"Updated safely");
});

test("deletion approval is invalidated if the reviewed record changes", async()=>{
  const h=harness([
    [{functionCall:{name:"delete_site_record",args:{collection:"notices",documentId:"notice-stale"}}}],
    [{text:"Prepared deletion review."}]
  ]);
  h.documents.set("notices/notice-stale",{name:"projects/ijmatics/databases/(default)/documents/notices/notice-stale",updateTime:"2026-12-04T10:00:00Z",fields:{
    title:{stringValue:"Reviewed title"},body:{stringValue:"Reviewed body"}
  }});
  const prepared=await call({message:"Delete notice notice-stale",history:[]});
  const token=prepared.data.pendingActions[0].approvalToken;
  h.documents.get("notices/notice-stale").updateTime="2026-12-04T10:02:00Z";
  const confirmed=await call({approveChanges:true,approvalToken:token});
  assert.equal(confirmed.status,400);
  assert.ok(h.documents.has("notices/notice-stale"));
});

test("Gemini receives function responses using the function role", async()=>{
  const h=harness([
    [{functionCall:{name:"list_site_records",args:{collection:"notices",limit:5}}}],
    [{text:"I found the notices."}]
  ]);
  h.documents.set("notices/notice-a",{name:"projects/ijmatics/databases/(default)/documents/notices/notice-a",fields:{title:{stringValue:"A notice"}}});
  const result=await call({message:"Show notices",history:[]});
  assert.equal(result.status,200);
  const modelCalls=h.calls.filter(x=>x.url.includes("generativelanguage.googleapis.com"));
  const responseContent=modelCalls[1].body.contents.find(x=>x.role==="function");
  assert.ok(responseContent);
  assert.equal(responseContent.parts[0].functionResponse.name,"list_site_records");
});

test("notice approval is signed, admin-bound, and cannot be forged by the browser", async()=>{
  const h=harness([
    [{functionCall:{name:"create_site_record",args:{collection:"notices",data:{title:"Schedule update",body:"New timetable posted."}}}}],
    [{text:"I prepared the notice for your review."}]
  ]);
  const prepared=await call({message:"Create a notice",history:[]});
  assert.equal(prepared.status,200);
  assert.equal(prepared.data.pendingActions.length,1);
  const token=prepared.data.pendingActions[0].approvalToken;
  assert.ok(token);

  const forged=await call({approveChanges:true,pendingActions:[{name:"create_site_record",args:{collection:"notices",data:{title:"Forged",body:"No"}}}]});
  assert.equal(forged.status,400);
  assert.equal(h.documents.size,0);

  const pieces=token.split(".");
  pieces[0]=(pieces[0][0]==="A"?"B":"A")+pieces[0].slice(1);
  const tampered=await call({approveChanges:true,approvalToken:pieces.join(".")});
  assert.equal(tampered.status,400);
  assert.equal(h.documents.size,0);

  const saved=await call({approveChanges:true,approvalToken:token});
  assert.equal(saved.status,200,JSON.stringify(saved.data));
  assert.equal(h.documents.size,1);
  const doc=[...h.documents.values()][0];
  assert.equal(doc.fields.title.stringValue,"Schedule update");

  const replay=await call({approveChanges:true,approvalToken:token});
  assert.equal(replay.status,200);
  assert.equal(h.documents.size,1);
  assert.match(replay.data.actions[0],/already saved/);
});

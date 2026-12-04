(function(){
'use strict';
const API='https://ijmatics-db-staging.jahangeerahmedu.workers.dev';
function id(){return (crypto.randomUUID?crypto.randomUUID():('d'+Date.now().toString(36)+Math.random().toString(36).slice(2)));}
function clone(x){return x==null?x:JSON.parse(JSON.stringify(x));}
class DocumentSnapshot{
 constructor(ref,exists,data){this.ref=ref;this.id=ref.id;this.exists=!!exists;this._data=data||null;}
 data(){return this._data?clone(this._data):undefined;}
 get(field){return this._data?this._data[field]:undefined;}
}
class QuerySnapshot{
 constructor(docs){this.docs=docs;this.size=docs.length;this.empty=!docs.length;}
 forEach(fn){this.docs.forEach(fn);}
}
class DocumentReference{
 constructor(client,path){this.client=client;this.path=path;this.id=path.split('/').pop();}
 collection(name){return new CollectionReference(this.client,this.path+'/'+String(name));}
 async get(){const r=await this.client.call({op:'get',path:this.path});return new DocumentSnapshot(this,!!r.exists,r.doc);}
 async set(data,options){await this.client.call({op:options&&options.merge?'patch':'put',path:this.path,data:clone(data||{})});}
 async update(data){await this.client.call({op:'patch',path:this.path,data:clone(data||{})});}
 async delete(){await this.client.call({op:'delete',path:this.path});}
}
class Query{
 constructor(client,path,group){this.client=client;this.path=path;this.group=!!group;this.filters=[];this.sort=null;this.max=null;}
 where(field,op,value){if(op!=='=='&&op!=='!='&&op!=='>'&&op!=='<'&&op!=='>='&&op!=='<=')throw new Error('This database adapter supports standard comparison filters only.');const q=this.copy();q.filters.push({field,op,value});return q;}
 orderBy(field,direction){const q=this.copy();q.sort={field,direction:direction==='desc'?'desc':'asc'};return q;}
 limit(n){const q=this.copy();q.max=Math.max(0,Math.min(5000,Number(n)||0));return q;}
 copy(){const q=new Query(this.client,this.path,this.group);q.filters=this.filters.slice();q.sort=this.sort;q.max=this.max;return q;}
 async get(){
  const r=this.group?await this.client.call({op:'group',collection:this.path}):await this.client.call({op:'list',path:this.path});
  let rows=(r.docs||[]).map(x=>({id:x.id,data:x.data,path:x.path}));
  rows=rows.filter(row=>this.filters.every(f=>{
   const v=row.data?.[f.field],w=f.value;
   switch(f.op){case '==':return v===w;case '!=':return v!==w;case '>':return v>w;case '<':return v<w;case '>=':return v>=w;case '<=':return v<=w;default:return false;}
  }));
  if(this.sort)rows.sort((a,b)=>{const x=a.data?.[this.sort.field],y=b.data?.[this.sort.field];const c=x==null?(y==null?0:-1):y==null?1:x<y?-1:x>y?1:0;return this.sort.direction==='desc'?-c:c;});
  if(this.max!==null)rows=rows.slice(0,this.max);
  return new QuerySnapshot(rows.map(row=>{const ref=new DocumentReference(this.client,row.path||this.path+'/'+row.id);return new DocumentSnapshot(ref,true,row.data);}));
 }
}
class CollectionReference extends Query{
 constructor(client,path){super(client,path,false);this.path=path;}
 doc(docId){return new DocumentReference(this.client,this.path+'/'+(docId||id()));}
 async add(data){const ref=this.doc();await this.client.call({op:'create',path:ref.path,data:clone(data||{})});return ref;}
}
class D1Client{
 constructor(auth){this.auth=auth;}
 async call(body){
  const user=this.auth.currentUser;
  if(!user)throw Object.assign(new Error('Sign in to continue.'),{code:'unauthenticated'});
  const token=await user.getIdToken();
  let r;
  try{r=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(body)});}
  catch(e){throw Object.assign(new Error('Could not reach the staging D1 API. Check the staging site origin, Worker availability and network connection.'),{code:'unavailable'});}
  const data=await r.json().catch(()=>({}));
  if(!r.ok){const code=r.status===401?'unauthenticated':r.status===403?'permission-denied':r.status===404?'not-found':r.status===429?'resource-exhausted':'unavailable';throw Object.assign(new Error(data.error||('D1 request failed ('+r.status+').')),{code});}
  return data;
 }
 collection(name){return new CollectionReference(this,String(name));}
 collectionGroup(name){return new Query(this,String(name),true);}
 batch(){
  const actions=[];
  const batch={
   set:(ref,data,options)=>{actions.push({path:ref.path,mode:options&&options.merge?'patch':'put',data:clone(data||{})});return batch;},
   update:(ref,data)=>{actions.push({path:ref.path,mode:'patch',data:clone(data||{})});return batch;},
   delete:(ref)=>{actions.push({path:ref.path,mode:'delete',data:{}});return batch;},
   commit:async()=>this.call({op:'batch',actions})
  };
  return batch;
 }
}
window.ijmFirestore=function(auth){return new D1Client(auth);};
})();
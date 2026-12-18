(() => {
  "use strict";
  const API = "https://ijmatics-result-engine.jahangeerahmedu.workers.dev";
  const $ = (id) => document.getElementById(id);
  const status = (message) => { const el=$("ijm-notif-status"); if(el) el.textContent=message; };
  const toastMessage = (message) => {
    const el=$("toast");
    if(el){ el.textContent=message; el.classList.add("show"); clearTimeout(window.__ijmToastTimer); window.__ijmToastTimer=setTimeout(()=>el.classList.remove("show"),5000); }
  };
  const vapidBytes = (value) => {
    const pad="=".repeat((4-value.length%4)%4);
    const raw=atob((value+pad).replace(/-/g,"+").replace(/_/g,"/"));
    return Uint8Array.from(raw,c=>c.charCodeAt(0));
  };
  async function api(path, method="GET", body) {
    const firebaseAuth=(typeof auth!=="undefined")?auth:null;
    const user=firebaseAuth?.currentUser;
    if(!user) throw new Error("Please sign in again to enable notifications.");
    const token=await user.getIdToken();
    const response=await fetch(API+path,{method,headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error||("Notification service error ("+response.status+")."));
    return data;
  }
  async function refreshStatus() {
    if(!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)){status("This browser does not support push notifications.");return;}
    if(Notification.permission==="denied"){status("Notifications are blocked in browser settings. Allow them for this site, then retry.");return;}
    const firebaseAuth=(typeof auth!=="undefined")?auth:null;
    if(!firebaseAuth?.currentUser){status("Sign in to connect notifications.");return;}
    try {
      const reg=await navigator.serviceWorker.ready;
      const sub=await reg.pushManager.getSubscription();
      const prefs=await api("/push/preferences");
      status(sub && prefs.enabled ? "Notifications are ON. Automatic study, test and result alerts are enabled." : "Notifications are not enabled on this device yet.");
      const button=$("ijm-enable-push");
      if(button) button.textContent=sub?"Refresh notification connection":"Enable notifications";
    } catch(e){status(e.message);}
  }
  async function enablePush() {
    const button=$("ijm-enable-push");
    if(button) button.disabled=true;
    try {
      if(!("serviceWorker" in navigator) || !("PushManager" in window)) throw new Error("This browser does not support push notifications.");
      const permission=await Notification.requestPermission();
      if(permission!=="granted") throw new Error("Please allow notifications in browser/site settings.");
      const reg=await navigator.serviceWorker.register("/service-worker.js");
      await navigator.serviceWorker.ready;
      const keyData=await api("/push/public-key");
      if(!keyData.publicKey) throw new Error("Push service public key is missing.");
      let sub=await reg.pushManager.getSubscription();
      if(!sub) sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:vapidBytes(keyData.publicKey)});
      await api("/push/subscribe","POST",{subscription:sub.toJSON()});
      await api("/push/preferences","POST",{enabled:true,examReminders:true,studyReminders:true,resultAlerts:true,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||"Asia/Karachi"});
      status("Notifications are ON. Automatic test, study and result alerts are enabled.");
      toastMessage("Ijmatics notifications enabled successfully.");
      if(button) button.textContent="Refresh notification connection";
    } catch(e){status(e.message);toastMessage(e.message);}
    finally {if(button) button.disabled=false;}
  }
  function addInAppNotification(data) {
    const list=$("ijm-notif-list");
    if(list){
      const item=document.createElement("div");
      item.style.cssText="padding:9px 3px;border-top:1px solid #e8edef;line-height:1.45";
      const strong=document.createElement("strong");strong.textContent=data.title||"Ijmatics update";
      const body=document.createElement("div");body.textContent=data.body||"You have a new update.";
      item.append(strong,body);list.prepend(item);
      while(list.children.length>5) list.lastElementChild.remove();
    }
    toastMessage((data.title||"Ijmatics")+": "+(data.body||"You have a new update."));
  }
  document.addEventListener("DOMContentLoaded",()=>{
    $("ijm-enable-push")?.addEventListener("click",enablePush);
    navigator.serviceWorker?.addEventListener("message",event=>{
      if(event.data?.type==="IJMATICS_PUSH") addInAppNotification(event.data);
      if(event.data?.type==="IJMATICS_OPEN_URL" && event.data.url) location.href=event.data.url;
    });
    const firebaseAuth=(typeof auth!=="undefined")?auth:null;
    if(firebaseAuth?.onAuthStateChanged) firebaseAuth.onAuthStateChanged(user=>{if(user) refreshStatus(); else status("Sign in to connect notifications.");});
  });
  window.ijmAnnouncePush = async function(payload) {
    const firebaseAuth=(typeof auth!=="undefined")?auth:null;
    const user=firebaseAuth?.currentUser;
    if(!user) throw new Error("Admin sign-in required for push announcement.");
    const token=await user.getIdToken();
    const response=await fetch(API+"/admin/push/announce",{method:"POST",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(payload)});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error||"Push announcement failed.");
    return data;
  };
  window.ijmRefreshPushStatus=refreshStatus;
})();
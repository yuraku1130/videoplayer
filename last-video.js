function check(signal){if(signal?.aborted)throw new DOMException('Cancelled','AbortError');}

// One local Blob per app path, outside the service-worker cache. Structured
// cloning a Blob avoids reading a whole video into a JS ArrayBuffer.
export function createLastVideoStore({indexedDB=globalThis.indexedDB,scope='default',now=Date.now,FileClass=globalThis.File,BlobClass=globalThis.Blob}={}){
  let ready=null,lastStamp=0;
  const stamp=()=>lastStamp=Math.max(now(),lastStamp+1);
  function open(){
    if(ready)return ready;
    ready=new Promise((resolve,reject)=>{
      if(!indexedDB){reject(new Error('Storage unavailable'));return;}
      let settled=false;
      const finish=(error,db)=>{if(settled){db?.close();return;}settled=true;clearTimeout(timer);error?reject(error):resolve(db);};
      const timer=setTimeout(()=>finish(new Error('Storage timeout')),2000);
      try{
        const request=indexedDB.open(`VideoPlayer-last-video:${scope}`,1);
        request.onupgradeneeded=()=>request.result.createObjectStore('video');
        request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();finish(null,db);};
        request.onerror=()=>finish(request.error||new Error('Storage unavailable'));
        request.onblocked=()=>finish(new Error('Storage blocked'));
      }catch(error){finish(error);}
    });
    return ready;
  }
  async function transaction(mode,work,signal){
    check(signal);const db=await open();check(signal);
    return new Promise((resolve,reject)=>{
      let tx,result;
      const abort=()=>{try{tx.abort();}catch{}};
      const cleanup=()=>signal?.removeEventListener('abort',abort);
      try{
        tx=db.transaction('video',mode);
        signal?.addEventListener('abort',abort,{once:true});
        tx.oncomplete=()=>{cleanup();resolve(result);};
        tx.onabort=tx.onerror=()=>{cleanup();reject(signal?.aborted?new DOMException('Cancelled','AbortError'):tx.error||new Error('Storage transaction failed'));};
        work(tx.objectStore('video'),value=>result=value);
      }catch(error){cleanup();abort();reject(error);}
    });
  }
  async function load({signal}={}){
    const record=await transaction('readonly',(store,done)=>{const request=store.get('last');request.onsuccess=()=>done(request.result);},signal);
    check(signal);if(!record?.blob)return null;
    if(!(record.blob instanceof BlobClass)||record.blob.size<=0||typeof record.name!=='string')throw new Error('Saved video unavailable');
    return new FileClass([record.blob],record.name,{type:record.blob.type,lastModified:record.lastModified||0});
  }
  async function write(record,signal){
    return transaction('readwrite',(store,done)=>{
      const request=store.get('last');
      request.onsuccess=()=>{
        if(request.result?.updatedAt>record.updatedAt){done(false);return;}
        store.put(record,'last');done(true);
      };
    },signal);
  }
  function save(file,{signal}={}){
    if(!(file instanceof BlobClass)||file.size<=0)return Promise.reject(new Error('Invalid video'));
    return write({blob:file,name:file.name||'video',lastModified:file.lastModified||0,updatedAt:stamp()},signal);
  }
  // A small tombstone also prevents a delayed older writer from restoring a
  // video after the user deliberately closed it. Only the app's copy is freed.
  function clear(){return write({blob:null,updatedAt:stamp()});}
  return {load,save,clear};
}

export function createLaunchRestore({load,onRestore,onEmpty=()=>{},onError=()=>{}}){
  let current=null;
  function cancel(){current?.abort();current=null;}
  async function start(){
    cancel();const controller=new AbortController();current=controller;
    try{
      const file=await load({signal:controller.signal});
      if(controller.signal.aborted||current!==controller)return;
      if(file)onRestore(file);else onEmpty();
    }catch(error){if(!controller.signal.aborted&&current===controller)onError(error);}
  }
  return {start,cancel};
}

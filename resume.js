const MAX_RECORDS=300;
function check(signal){if(signal?.aborted)throw new DOMException('Cancelled','AbortError');}

// Bounded content fingerprint; independent of picker-generated names/mtime.
// Never read an entire multi-GB video into memory or upload its data.
export async function identifyFile(file,{signal,crypto=globalThis.crypto}={}){
  check(signal);if(!crypto?.subtle)throw new Error('Secure storage identification unavailable');
  const block=65536, offsets=[...new Set([0,Math.max(0,Math.floor((file.size-block)/2)),Math.max(0,file.size-block)])];
  const header=new TextEncoder().encode(`VideoPlayer-fingerprint-v1:${file.size}:`),parts=[header];
  for(const offset of offsets){parts.push(new Uint8Array(await file.slice(offset,offset+block).arrayBuffer()));check(signal);}
  const data=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;
  for(const part of parts){data.set(part,offset);offset+=part.length;}
  const hash=await crypto.subtle.digest('SHA-256',data);check(signal);
  return [...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('');
}

export function resumePosition(record,duration){
  if(!record||record.completed||!Number.isFinite(record.position)||record.position<0||!Number.isFinite(duration)||duration<=0)return 0;
  if(Number.isFinite(record.duration)&&Math.abs(record.duration-duration)>1)return 0;
  return Math.min(record.position,Math.max(0,duration-.05));
}

export function createResumeStore({indexedDB=globalThis.indexedDB,onError=()=>{}}={}){
  let reported=false;
  const fail=()=>{if(!reported){reported=true;onError();}};
  const ready=new Promise(resolve=>{
    if(!indexedDB){fail();resolve(null);return;}
    let settled=false;
    const timer=setTimeout(()=>{settled=true;fail();resolve(null);},2000);
    try{
      const request=indexedDB.open('VideoPlayer-local',1);
      request.onupgradeneeded=()=>{const store=request.result.createObjectStore('resume',{keyPath:'key'});store.createIndex('updatedAt','updatedAt');};
      request.onsuccess=()=>{clearTimeout(timer);if(settled){request.result.close();return;}settled=true;request.result.onversionchange=()=>request.result.close();resolve(request.result);};
      request.onerror=request.onblocked=()=>{clearTimeout(timer);settled=true;fail();resolve(null);};
    }catch{clearTimeout(timer);settled=true;fail();resolve(null);}
  });
  async function get(key){
    const db=await ready;if(!db)return null;
    return new Promise(resolve=>{try{const tx=db.transaction('resume','readonly'),request=tx.objectStore('resume').get(key);request.onsuccess=()=>resolve(request.result||null);tx.onerror=tx.onabort=()=>{fail();resolve(null);};}catch{fail();resolve(null);}});
  }
  async function put(record){
    const db=await ready;if(!db)return false;
    return new Promise(resolve=>{try{
      const tx=db.transaction('resume','readwrite'),store=tx.objectStore('resume'),get=store.get(record.key);
      get.onsuccess=()=>{
        if(get.result?.updatedAt>record.updatedAt)return;
        store.put(record);
        const count=store.count();count.onsuccess=()=>{
          let excess=count.result-MAX_RECORDS;if(excess<=0)return;
          const cursor=store.index('updatedAt').openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(c&&excess>0){c.delete();excess--;c.continue();}};
        };
      };
      tx.oncomplete=()=>resolve(true);tx.onerror=tx.onabort=()=>{fail();resolve(false);};
    }catch{fail();resolve(false);}});
  }
  return {get,put};
}

export function createResumeSession({file,store,signal,identify=identifyFile,now=Date.now,onError=()=>{}}){
  let key=null,active=true,loaded=false,lastStamp=0;
  const ready=identify(file,{signal}).then(async id=>{check(signal);if(!active)return null;key=id;return store.get(id);}).catch(error=>{if(error.name!=='AbortError')onError();return null;});
  return {
    async restore(duration){const record=await ready;check(signal);return active?resumePosition(record,duration):null;},
    activate(){if(active&&!signal?.aborted)loaded=true;},
    save({position,duration,completed=false}){
      if(!active||!loaded||!key||!Number.isFinite(position)||!Number.isFinite(duration)||duration<=0)return Promise.resolve(false);
      lastStamp=Math.max(now(),lastStamp+1);
      return store.put({key,position:completed?0:Math.min(Math.max(0,position),duration),duration,completed,updatedAt:lastStamp});
    },
    close(){active=false;loaded=false;}
  };
}

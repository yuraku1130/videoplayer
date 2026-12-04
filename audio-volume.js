import {clamp} from './core.js';

// One graph for the reusable video element, created only after a volume gesture.
// iOS system volume is never changed. Gain only attenuates this video's audio.
export function createVolumeControl({video,AudioContextClass,preferGain=false,allowGain=true,onChange=()=>{},onError=()=>{}}) {
  let native=false,value=100,available=true,context=null,source=null,gain=null,pending=null,disposed=false;
  let revision=0,lastApplied=null;
  try {const old=video.volume;video.volume=.37;native=Math.abs(video.volume-.37)<.01;video.volume=old;value=old*100;} catch {}
  if(preferGain&&typeof AudioContextClass==='function'){native=false;try{video.volume=1;}catch{}}
  available=native||allowGain&&typeof AudioContextClass==='function';
  const state=()=>({value:native?video.volume*100:value,muted:video.muted,available,routed:!!source,backend:native?'media':gain?'gain':'pending'});
  const publish=()=>{if(!disposed)onChange(state());};
  function apply(){
    const target=video.muted?0:value/100;
    if(gain&&context?.state!=='closed'&&target!==lastApplied){gain.gain.setTargetAtTime(target,context.currentTime,.015);lastApplied=target;}
    publish();
  }
  video.addEventListener('volumechange',apply);
  async function prepare({retry=false}={}) {
    if(disposed||!available||native)return native;
    if(pending){if(retry&&context?.state==='suspended')context.resume().catch(()=>{});return pending;}
    try {if(!context)context=new AudioContextClass();} catch {available=false;publish();onError();return false;}
    const selected=context;
    const ticket=revision;
    let resumed;
    try {resumed=selected.state==='running'?Promise.resolve():selected.resume();} catch {onError();return false;}
    pending=(async()=>{
      try {
        await resumed;
        if(disposed||ticket!==revision||!allowGain||selected.state!=='running')return false;
        if(!source){
          gain=selected.createGain();
          gain.gain.value=video.muted?0:value/100;
          gain.connect(selected.destination);
          source=selected.createMediaElementSource(video);
          source.connect(gain);
        }
        apply();return true;
      } catch (error) {
        if(disposed||ticket!==revision)return false;
        if(error.name==='NotAllowedError'){publish();onError();return false;}
        // If routing has begun, preserve a connected audio output on failure.
        if(source){try{source.disconnect();source.connect(selected.destination);}catch{}}
        available=false;publish();onError();return false;
      } finally {pending=null;}
    })();
    return pending;
  }
  function set(next){
    if(disposed||!available){onError();return;}
    value=clamp(next,0,100);video.muted=false;
    if(native)video.volume=value/100;
    else if(!gain&&!pending)prepare();
    apply();
  }
  async function resume(){if(context)return prepare({retry:true});return true;}
  function setGainEnabled(enabled){
    if(native)return false;
    if(allowGain===enabled)return !!source;
    allowGain=enabled;++revision;available=enabled&&typeof AudioContextClass==='function';
    if(!enabled&&!source&&context){const old=context;context=null;old.close().catch(()=>{});}
    publish();return !!source;
  }
  async function suspend(){if(context?.state==='running'){try{await context.suspend();}catch{}}}
  async function dispose(){
    disposed=true;++revision;video.removeEventListener('volumechange',apply);
    try{source?.disconnect();gain?.disconnect();if(context&&context.state!=='closed')await context.close();}catch{}
  }
  return {set,prepare,resume,suspend,dispose,setGainEnabled,get state(){return state();}};
}

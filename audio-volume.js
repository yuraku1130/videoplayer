import {clamp} from './core.js';

// One graph for the reusable video element, created only after a volume gesture.
// iOS system volume is never changed. Gain only attenuates this video's audio.
export function createVolumeControl({video,AudioContextClass,preferGain=false,onChange=()=>{},onError=()=>{}}) {
  let native=false,value=100,available=true,context=null,source=null,gain=null,pending=null,disposed=false;
  try {const old=video.volume;video.volume=.37;native=Math.abs(video.volume-.37)<.01;video.volume=old;value=old*100;} catch {}
  if(preferGain&&typeof AudioContextClass==='function'){native=false;try{video.volume=1;}catch{}}
  available=native||typeof AudioContextClass==='function';
  const state=()=>({value:native?video.volume*100:value,muted:video.muted,available,backend:native?'media':gain?'gain':'pending'});
  const publish=()=>{if(!disposed)onChange(state());};
  function apply(){
    if(gain&&context?.state!=='closed')gain.gain.setTargetAtTime(video.muted?0:value/100,context.currentTime,.015);
    publish();
  }
  video.addEventListener('volumechange',apply);
  async function prepare({retry=false}={}) {
    if(disposed||!available||native)return native;
    if(pending){if(retry&&context?.state==='suspended')context.resume().catch(()=>{});return pending;}
    try {if(!context)context=new AudioContextClass();} catch {available=false;publish();onError();return false;}
    const selected=context;
    let resumed;
    try {resumed=selected.state==='running'?Promise.resolve():selected.resume();} catch {onError();return false;}
    pending=(async()=>{
      try {
        await resumed;
        if(disposed||selected.state!=='running')return false;
        if(!source){
          gain=selected.createGain();
          gain.gain.value=video.muted?0:value/100;
          gain.connect(selected.destination);
          source=selected.createMediaElementSource(video);
          source.connect(gain);
        }
        apply();return true;
      } catch (error) {
        if(disposed)return false;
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
  async function suspend(){if(context?.state==='running'){try{await context.suspend();}catch{}}}
  async function dispose(){
    disposed=true;video.removeEventListener('volumechange',apply);
    try{source?.disconnect();gain?.disconnect();if(context&&context.state!=='closed')await context.close();}catch{}
  }
  return {set,prepare,resume,suspend,dispose,get state(){return state();}};
}

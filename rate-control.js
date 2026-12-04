import {clamp} from './core.js';

// Coalesce pointer-move rate changes: Safari can interrupt audio per assignment.
export function createRateScheduler({apply,preview,setTimer=setTimeout,clearTimer=clearTimeout}){
  let next=null,timer=null,revision=0;
  function cancel(){++revision;if(timer!==null)clearTimer(timer);timer=null;next=null;}
  function flush(){const value=next;cancel();if(value!==null)apply(value);}
  function set(value){next=clamp(value,.1,10);preview(next);++revision;if(timer!==null)clearTimer(timer);const ticket=revision;timer=setTimer(()=>{if(ticket===revision)flush();},150);}
  return {set,flush,cancel,get pending(){return next;}};
}

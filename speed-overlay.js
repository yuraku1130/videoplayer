import {clamp} from './core.js';

// A logarithmic scale keeps 1x at the middle of the 0.1x–10x bar.
export const speedLevel = rate => (Math.log10(clamp(rate,.1,10)) + 1) / 2;
export const levelSpeed = level => clamp(Math.round(10 ** (clamp(level,0,1) * 2 - 1) * 10) / 10,.1,10);

export function createSpeedOverlay({render, setTimer = setTimeout, clearTimer = clearTimeout}) {
  let visible = false, rate = 1, timer = null, revision = 0;
  const draw = () => render({visible, rate, level:speedLevel(rate)});
  function clear() { ++revision; if (timer !== null) clearTimer(timer); timer = null; }
  function begin(value) { clear(); visible = true; rate = clamp(value,.1,10); draw(); }
  function update(value) { rate = clamp(value,.1,10); if (visible) draw(); }
  function hide() { clear(); visible = false; draw(); }
  function end() {
    if (!visible) return;
    clear(); const ticket = revision;
    timer = setTimer(() => { if (ticket === revision) { timer = null; visible = false; draw(); } },900);
  }
  return {begin,update,end,hide};
}

export function createTransientOverlay({render,setTimer=setTimeout,clearTimer=clearTimeout}){
  let visible=false,value=null,timer=null,revision=0;
  const draw=()=>render({visible,value});
  function clear(){++revision;if(timer!==null)clearTimer(timer);timer=null;}
  function begin(next){clear();value=next;visible=true;draw();}
  function update(next){value=next;if(visible)draw();}
  function hide(){clear();visible=false;draw();}
  function end(){if(!visible)return;clear();const ticket=revision;timer=setTimer(()=>{if(ticket===revision){timer=null;visible=false;draw();}},900);}
  return {begin,update,hide,end};
}

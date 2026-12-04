import {clamp} from './core.js';

// One bounded touch operation. Up = +0.1 per 20 CSS px, down = -0.1.
// Anchor to the initial rate/position so repeated move events never accumulate
// rounding errors or change playback, position, brightness, or another video's rate.
export function createSpeedSwipe({getRate, setRate, onActive = () => {}, onEnd = () => {}}) {
  let touch = null;
  function start({id, x, y, left, width, pointerType, primary = true}, ready) {
    if (!ready || touch || !primary || !['touch','pen'].includes(pointerType) || width <= 0 || x < left + width / 2) return false;
    touch = {id, x, y, rate:getRate(), last:getRate(), moved:false, active:false, horizontal:false};
    return true;
  }
  function move({id, x, y}) {
    if (!touch || touch.id !== id) return false;
    const up = touch.y - y, sideways = Math.abs(x - touch.x);
    if (Math.max(Math.abs(up),sideways) >= 10) touch.moved = true;
    if (!touch.active && !touch.horizontal && touch.moved) {
      if (Math.abs(up) > sideways * 1.25) { touch.active = true; onActive(); }
      else if (sideways > Math.abs(up) * 1.25) touch.horizontal = true;
    }
    if (!touch.active) return false;
    const rate = clamp(Math.round((touch.rate + Math.trunc(up / 20) * .1) * 100) / 100,.1,10);
    if (rate !== touch.last) { touch.last = rate; setRate(rate); }
    return true;
  }
  function finish(id) {
    if (!touch || (id !== undefined && id !== touch.id)) return false;
    const {moved,active} = touch;
    touch = null;
    if (active) onEnd();
    return moved;
  }
  return {start,move,finish,cancel:() => finish(),get active(){return touch?.active || false;},get tracking(){return !!touch;}};
}

// Direction is locked once per touch: horizontal seek, left vertical brightness,
// right vertical speed. Seek previews are committed once, only on release.
export function createMediaGestures({getRate,setRate,getBrightness,setBrightness,getPosition,getDuration,onStart=()=>{},onSeekPreview=()=>{},onSeekCommit=()=>{},onEnd=()=>{}}){
  let touch=null;
  function start({id,x,y,left,width,height,pointerType,primary=true},ready){
    if(!ready||touch||!primary||!['touch','pen'].includes(pointerType)||width<=0||height<=0)return false;
    const duration=getDuration();
    touch={id,x,y,width,height,right:x>=left+width/2,rate:getRate(),brightness:getBrightness(),position:getPosition(),duration:Number.isFinite(duration)?Math.max(0,duration):0,kind:null,moved:false,target:null,last:null};
    return true;
  }
  function move({id,x,y}){
    if(!touch||touch.id!==id)return false;
    const dx=x-touch.x,up=touch.y-y;
    if(Math.max(Math.abs(dx),Math.abs(up))>=10)touch.moved=true;
    if(!touch.kind&&touch.moved){
      if(Math.abs(dx)>Math.abs(up)*1.25)touch.kind='seek';
      else if(Math.abs(up)>Math.abs(dx)*1.25)touch.kind=touch.right?'speed':'brightness';
      if(touch.kind)onStart(touch.kind);
    }
    if(!touch.kind)return false;
    if(touch.kind==='seek'){
      const span=clamp(touch.duration*.2,10,120);
      touch.target=clamp(touch.position+dx/touch.width*span,0,touch.duration);
      if(touch.target!==touch.last){touch.last=touch.target;onSeekPreview({target:touch.target,delta:touch.target-touch.position,duration:touch.duration});}
    }else if(touch.kind==='speed'){
      const target=clamp(Math.round((touch.rate+Math.trunc(up/20)*.1)*100)/100,.1,10);
      if(target!==touch.last){touch.last=target;setRate(target);}
    }else{
      const target=clamp(touch.brightness+up/touch.height*100,0,100);
      if(target!==touch.last){touch.last=target;setBrightness(target);}
    }
    return true;
  }
  function finish(id,{cancelled=false}={}){
    if(!touch||(id!==undefined&&touch.id!==id))return false;
    const done=touch;touch=null;
    if(!cancelled&&done.kind==='seek'&&done.target!==null)onSeekCommit(done.target);
    if(done.kind)onEnd(done.kind,{cancelled});
    return done.moved;
  }
  return {start,move,finish,cancel:()=>finish(undefined,{cancelled:true}),get tracking(){return !!touch;},get active(){return !!touch?.kind;},get kind(){return touch?.kind;}};
}

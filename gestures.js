import {clamp} from './core.js';

// One bounded touch operation. Up = +0.1 per 20 CSS px, down = -0.1.
// Anchor to the initial rate/position so repeated move events never accumulate
// rounding errors or change playback, position, volume, or another video's rate.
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

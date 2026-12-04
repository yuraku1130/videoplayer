export const clamp = (value, min, max) => Math.min(max, Math.max(min, Number.isFinite(Number(value)) ? Number(value) : min));
export function time(seconds) {
  const n = Math.floor(Math.max(0, Number.isFinite(seconds) ? seconds : 0));
  const s = String(n % 60).padStart(2, '0');
  const m = Math.floor(n / 60) % 60;
  return n >= 3600 ? `${Math.floor(n / 3600)}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
export function times(position, duration, remaining) {
  return `${time(position)} / ${remaining ? '-' : ''}${time(remaining ? Math.max(0, duration - position) : duration)}`;
}
export function wheelAccumulator() {
  let rest = 0;
  return event => {
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 320 : 1;
    rest -= event.deltaY * scale;
    const steps = Math.trunc(rest / 80);
    rest -= steps * 80;
    return steps;
  };
}
export function captureName(name, seconds, id) {
  const n = Math.round(Math.max(0, seconds) * 1000);
  const stamp = `${String(Math.floor(n / 3600000)).padStart(2,'0')}h${String(Math.floor(n / 60000) % 60).padStart(2,'0')}m${String(Math.floor(n / 1000) % 60).padStart(2,'0')}s${String(n % 1000).padStart(3,'0')}ms`;
  return `${name.replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'video'}_${stamp}_${id}.png`;
}

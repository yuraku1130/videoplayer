// Keep app fullscreen separate from the browser's fullscreen API: iPhone Home
// Screen apps already own their viewport and must retain custom touch controls.
export function createFullscreenController({document, player, video, standalone, onChange, onFallback}) {
  let active = false, automatic = false, native = false, epoch = 0;
  let ownedRoot = false;
  const publish = () => onChange({active, automatic, native});
  const reset = () => { active = false; automatic = false; native = false; publish(); };
  async function enter({auto = false} = {}) {
    if (active) return;
    const ticket = ++epoch;
    active = true; automatic = auto; native = false; publish();
    if (player.requestFullscreen && document.fullscreenEnabled) {
      try {
        await player.requestFullscreen();
        if (ticket !== epoch) {
          if (!active && document.fullscreenElement === player) await document.exitFullscreen();
          return;
        }
        ownedRoot = document.fullscreenElement === player;
        return;
      } catch { if (ticket !== epoch) return; }
    }
    // Only a deliberate button press can invoke iPhone's native video player.
    // It receives its own gestures, so prefer app fullscreen in installed PWAs.
    if (!auto && !standalone() && video.videoWidth && video.webkitSupportsFullscreen !== false && typeof video.webkitEnterFullscreen === 'function') {
      try { video.webkitEnterFullscreen(); native = true; publish(); return; }
      catch { /* Retain the usable app viewport and show the browser limitation. */ }
    }
    if (!standalone()) onFallback();
  }
  async function exit() {
    ++epoch;
    const wasNative = native || video.webkitDisplayingFullscreen;
    reset();
    if (wasNative && typeof video.webkitExitFullscreen === 'function') {
      try { video.webkitExitFullscreen(); } catch { /* The system may already have closed it. */ }
    }
    if (document.fullscreenElement === player) {
      try { await document.exitFullscreen(); }
      catch {
        if (document.fullscreenElement === player) { active = true; ownedRoot = true; publish(); }
      }
    }
    ownedRoot = document.fullscreenElement === player;
  }
  function rootChanged() {
    if (document.fullscreenElement === player) { ownedRoot = true; return; }
    if (ownedRoot) { ownedRoot = false; ++epoch; reset(); }
  }
  function nativeBegan() { native = true; active = true; publish(); }
  function nativeEnded() { ++epoch; reset(); }
  document.addEventListener('fullscreenchange', rootChanged);
  video.addEventListener('webkitbeginfullscreen', nativeBegan);
  video.addEventListener('webkitendfullscreen', nativeEnded);
  return {
    enter, exit,
    replaceVideo(next){
      video.removeEventListener('webkitbeginfullscreen',nativeBegan);
      video.removeEventListener('webkitendfullscreen',nativeEnded);
      if(native&&video.webkitDisplayingFullscreen){try{video.webkitExitFullscreen();}catch{}}
      video=next;native=false;
      video.addEventListener('webkitbeginfullscreen',nativeBegan);
      video.addEventListener('webkitendfullscreen',nativeEnded);
    },
    toggle: () => active || document.fullscreenElement === player || video.webkitDisplayingFullscreen ? exit() : enter(),
    get state() { return {active, automatic, native}; }
  };
}

export function createLandscapeController({isMobile, isReady, fullscreen}) {
  let previous = null;
  return (landscape, {force = false} = {}) => {
    const changed = previous !== landscape;
    previous = landscape;
    if (!isMobile() || !isReady()) return;
    if (landscape && (changed || force) && !fullscreen.state.active) return fullscreen.enter({auto:true});
    if (!landscape && fullscreen.state.active && fullscreen.state.automatic) return fullscreen.exit();
  };
}

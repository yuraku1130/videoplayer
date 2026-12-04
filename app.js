import {clamp, time, times, wheelAccumulator, captureName} from './core.js';
import {createFullscreenController, createLandscapeController} from './fullscreen.js';
import {createSpeedSwipe} from './gestures.js';
import {createSpeedOverlay, levelSpeed} from './speed-overlay.js';
const $ = id => document.getElementById(id);
const video = $('video');
let mediaUrl = null, file = null, generation = 0, opening = null;
let seeking = false, beforeSeekPlaying = false, remaining = false, expanded = false, captureBusy = false;
let captureGeneration = 0, captureAbort = null;
let rotation = 0, flip = false, fit = 'contain';
const downloads = new Set();
const playbackButtons = ['play','back','forward','capture'];
let panelTimer = null, orientationTimer = null, suppressStageClickUntil = 0;
const controlPointers = new Set();
const standalone = () => navigator.standalone === true || window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
const fullscreen = createFullscreenController({
  document, player:$('player'), video, standalone,
  onChange: state => {
    const entering = !expanded && state.active;
    expanded = state.active;
    $('player').classList.toggle('expanded',expanded);
    $('fullscreen').setAttribute('aria-label',expanded ? '全画面を解除' : '全画面');
    $('fullscreen').setAttribute('aria-pressed',String(expanded));
    clearTimeout(panelTimer);
    if (entering || !expanded) $('player').classList.remove('controls-visible');
    if (expanded && $('dialog').open) showControls();
  },
  onFallback: () => message('画面内で全画面表示中。Safariのバーを隠し、右スワイプ操作を使うにはホーム画面から起動してください。')
});
function showControls() {
  if (!expanded) return;
  $('player').classList.add('controls-visible');
  clearTimeout(panelTimer);
  panelTimer = setTimeout(() => {
    if (!expanded) return;
    if ($('dialog').open || seeking || controlPointers.size || swipe.active) { showControls(); return; }
    $('player').classList.remove('controls-visible');
  },2000);
}
function landscape() {
  const type = window.screen.orientation?.type;
  if (type) return type.startsWith('landscape');
  if (typeof window.orientation === 'number') return Math.abs(window.orientation) === 90;
  return window.matchMedia('(orientation: landscape)').matches;
}
const updateLandscape = createLandscapeController({
  isMobile:() => window.matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0,
  isReady:() => !!file && video.videoWidth > 0 && !$('play').disabled,
  fullscreen
});
function scheduleOrientation() {
  clearTimeout(orientationTimer);
  orientationTimer = setTimeout(() => { cancelSwipe(); updateLandscape(landscape()); },150);
}
window.screen.orientation?.addEventListener('change',scheduleOrientation);
window.addEventListener('orientationchange',scheduleOrientation);
window.addEventListener('resize',scheduleOrientation);
const speedOverlay = createSpeedOverlay({render:({visible,rate,level}) => {
  $('speedHud').hidden = !visible;
  $('speedHud').classList.toggle('is-low',level < .18);
  $('speedHudValue').textContent = `${Number(rate.toFixed(2))}×`;
  $('speedHudFill').style.transform = `scaleY(${level})`;
  $('speedHudInput').value = Math.round(level * 1000);
  $('speedHudInput').setAttribute('aria-valuetext',`${Number(rate.toFixed(2))}倍`);
}});
function hideControlsForSpeed() {
  clearTimeout(panelTimer);
  $('player').classList.remove('controls-visible');
}
const swipe = createSpeedSwipe({
  getRate:() => video.playbackRate,
  setRate:setSpeed,
  onActive:() => { hideControlsForSpeed(); speedOverlay.begin(video.playbackRate); },
  onEnd:() => speedOverlay.end()
});
function cancelSwipe() {
  if (swipe.cancel()) suppressStageClickUntil = performance.now() + 700;
  speedOverlay.hide();
}
function finishSwipe(event) {
  if (swipe.finish(event.pointerId)) suppressStageClickUntil = performance.now() + 700;
}
$('stage').addEventListener('pointerdown',event => {
  if (event.target.closest('#speedHud')) return;
  if (!event.isPrimary) { cancelSwipe(); return; }
  const rect = $('stage').getBoundingClientRect();
  if (swipe.start({id:event.pointerId,x:event.clientX,y:event.clientY,left:rect.left,width:rect.width,pointerType:event.pointerType,primary:event.isPrimary},!!file && !$('play').disabled)) {
    $('stage').setPointerCapture(event.pointerId);
  }
});
$('stage').addEventListener('pointermove',event => {
  if (event.target.closest('#speedHud')) return;
  if (event.pointerType === 'mouse') showControls();
  if (swipe.move({id:event.pointerId,x:event.clientX,y:event.clientY})) { event.preventDefault(); event.stopPropagation(); }
},{passive:false});
$('stage').addEventListener('pointerup',finishSwipe);
$('stage').addEventListener('pointercancel',cancelSwipe);
$('stage').addEventListener('lostpointercapture',() => { if (swipe.tracking) cancelSwipe(); });
let hudPointer = null;
$('speedHud').addEventListener('pointerdown',event => {
  event.stopPropagation(); hudPointer = event.pointerId;
  hideControlsForSpeed(); speedOverlay.begin(video.playbackRate);
});
$('speedHudInput').addEventListener('input',event => setSpeed(levelSpeed(Number(event.target.value) / 1000)));
window.addEventListener('pointerup',event => {
  if (hudPointer === event.pointerId) { hudPointer = null; speedOverlay.end(); }
});
window.addEventListener('pointercancel',event => {
  if (hudPointer === event.pointerId) { hudPointer = null; speedOverlay.hide(); }
});
$('speedHudInput').addEventListener('keydown',event => { event.stopPropagation(); speedOverlay.begin(video.playbackRate); });
$('speedHudInput').addEventListener('keyup',() => speedOverlay.end());
document.addEventListener('pointerdown',event => {
  if (!event.isPrimary && event.pointerType === 'touch') cancelSwipe();
  if (event.target.closest('.panel,.topbar')) { controlPointers.add(event.pointerId); showControls(); }
});
window.addEventListener('pointerup',event => { if (controlPointers.delete(event.pointerId)) showControls(); });
window.addEventListener('pointercancel',event => { controlPointers.delete(event.pointerId); });
window.addEventListener('blur',() => { cancelSwipe(); hudPointer = null; controlPointers.clear(); });
document.addEventListener('keydown',showControls);
function message(text, error = false) { $('notice').textContent = text; $('notice').classList.toggle('error', error); }
function syncTime() {
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  if (!seeking) $('seek').value = video.currentTime || 0;
  $('time').textContent = times(seeking ? Number($('seek').value) : video.currentTime, duration, remaining);
  $('time').setAttribute('aria-label', `${remaining ? '現在時間と残り時間' : '現在時間と総時間'}。タップで切替`);
  $('seek').setAttribute('aria-valuetext', time(Number($('seek').value)));
}
function syncPlay() {
  $('playIcon').setAttribute('href', video.paused ? '#i-play' : '#i-pause');
  $('play').setAttribute('aria-label', video.paused ? '再生' : '一時停止');
}
function syncSpeed() {
  $('speed').value = Math.min(video.playbackRate, 4);
  $('speedValue').textContent = `${Number(video.playbackRate.toFixed(2))}×`;
  speedOverlay.update(video.playbackRate);
}
function setSpeed(value) {
  try {
    video.playbackRate = clamp(value, .1, 10);
    syncSpeed();
  } catch { syncSpeed(); message('この端末では指定した再生速度を使えません。', true); }
}
function syncVolume() {
  $('volumeIcon').setAttribute('href', video.muted ? '#i-mute' : '#i-volume');
  $('mute').setAttribute('aria-label', video.muted ? 'ミュート解除' : 'ミュート');
  $('mute').setAttribute('aria-pressed', String(video.muted));
  if (volumeWritable) {
    $('volume').value = video.muted ? 0 : video.volume * 100;
    $('volumeValue').textContent = video.muted ? '0%' : `${Math.round(video.volume * 100)}%`;
  } else $('volumeValue').textContent = video.muted ? '消音' : '本体音量';
}
// Test the actual setter; an iPhone-like user agent alone is not a capability test.
const oldVolume = video.volume;
video.volume = .37;
const volumeWritable = Math.abs(video.volume - .37) < .01;
video.volume = oldVolume;
$('volume').disabled = !volumeWritable;
$('volumeArea').classList.toggle('system-volume', !volumeWritable);
if (!volumeWritable) $('volume').title = '音量はiPhone本体のボタンで調整してください';
syncVolume();
function setVolume(value) {
  if (!volumeWritable) { message('音量はiPhone本体のボタンで調整してください。'); return; }
  video.volume = clamp(value, 0, 100) / 100;
  video.muted = false;
  syncVolume();
}
function disableSubtitles() { for (const track of video.textTracks) track.mode = 'disabled'; }
video.textTracks.addEventListener('addtrack', disableSubtitles);
video.textTracks.addEventListener('change', () => {
  if ([...video.textTracks].some(t => t.mode !== 'disabled')) disableSubtitles();
});
async function play() {
  if (!$('play').disabled) {
    const epoch = generation;
    try {
      await video.play();
      if (epoch === generation) message('再生中');
    } catch (error) {
      if (epoch !== generation || error.name === 'AbortError') return;
      message(error.name === 'NotAllowedError' ? '再生ボタンをタップして開始してください。' : '再生できません。別の動画を開いてください。', error.name !== 'NotAllowedError');
    }
  }
}
function togglePlay() { if (file && !$('play').disabled) video.paused ? play() : video.pause(); }
function seekTo(value) { if (Number.isFinite(video.duration) && video.videoWidth) video.currentTime = clamp(value, 0, video.duration); }
function seekRelative(delta) { seekTo(video.currentTime + delta); }
function resetView() { rotation = 0; flip = false; fit = 'contain'; applyView(); }
function applyView() {
  video.style.objectFit = fit;
  video.style.transform = `rotate(${rotation}deg) scaleX(${flip ? -1 : 1})`;
  // Rotated images must still fit inside the video region.
  const sideways = rotation % 180 !== 0;
  const rect = $('stage').getBoundingClientRect();
  video.style.width = `${sideways ? rect.height : rect.width}px`;
  video.style.height = `${sideways ? rect.width : rect.height}px`;
}
new ResizeObserver(applyView).observe($('stage'));
function releaseMedia({keepFullscreen = false} = {}) {
  generation++;
  cancelSwipe();
  hudPointer = null;
  clearTimeout(orientationTimer);
  controlPointers.clear();
  if (!keepFullscreen) fullscreen.exit();
  else showControls();
  opening?.abort();
  captureGeneration++;
  captureAbort?.abort();
  if ($('dialog').open) $('dialog').close();
  $('dialogBody').replaceChildren();
  captureBusy = false;
  video.pause();
  video.removeAttribute('src');
  video.load();
  if (mediaUrl) URL.revokeObjectURL(mediaUrl);
  mediaUrl = null;
  file = null;
  seeking = false;
  $('seek').value = 0; $('seek').max = 1; $('seek').disabled = true;
  playbackButtons.forEach(id => $(id).disabled = true);
  $('stage').classList.remove('loaded');
  $('empty').hidden = false;
  $('fileName').textContent = 'VideoPlayer';
  syncPlay(); syncTime();
}
function openFile(selected) {
  if (!selected) return;
  releaseMedia({keepFullscreen:true});
  resetView();
  file = selected;
  const epoch = generation;
  const controller = new AbortController();
  opening = controller;
  const on = (name, fn) => video.addEventListener(name, () => { if (epoch === generation) fn(); }, {signal:controller.signal});
  mediaUrl = URL.createObjectURL(selected);
  message('動画を読み込んでいます…');
  $('fileName').textContent = selected.name;
  setSpeed(1);
  on('loadedmetadata', () => {
    disableSubtitles();
    if (!video.videoWidth || !Number.isFinite(video.duration)) { fail('映像を読み込めません。対応する動画を開いてください。'); return; }
    $('stage').classList.add('loaded'); $('empty').hidden = true;
    $('seek').max = video.duration; $('seek').disabled = false;
    playbackButtons.forEach(id => $(id).disabled = false);
    syncTime(); applyView();
    message('再生ボタンをタップして開始してください。');
    updateLandscape(landscape(),{force:true});
    play();
  });
  on('error', () => fail('この動画は再生できません。MP4（H.264/AAC）など別の動画を開いてください。'));
  video.src = mediaUrl;
  video.load();
}
function fail(text) { releaseMedia(); message(text, true); }
function pickFile() { $('file').value = ''; $('file').click(); }
$('file').addEventListener('change', () => openFile($('file').files[0]));
['open','openEmpty'].forEach(id => $(id).addEventListener('click', pickFile));
$('play').addEventListener('click', togglePlay);
$('back').addEventListener('click', () => seekRelative(-5));
$('forward').addEventListener('click', () => seekRelative(5));
$('mute').addEventListener('click', () => { video.muted = !video.muted; syncVolume(); });
$('volume').addEventListener('input', e => setVolume(e.target.value));
$('speed').addEventListener('input', e => setSpeed(e.target.value));
$('speedValue').addEventListener('click', () => setSpeed(1));
$('time').addEventListener('click', () => { remaining = !remaining; syncTime(); });
$('stage').addEventListener('click', e => {
  if (e.target !== video && e.target !== $('stage')) return;
  if (e.detail !== 0 && performance.now() < suppressStageClickUntil) {
    suppressStageClickUntil = 0; e.preventDefault(); e.stopPropagation(); return;
  }
  if (expanded) showControls();
  else togglePlay();
});
['timeupdate','durationchange'].forEach(type => video.addEventListener(type, syncTime));
video.addEventListener('seeked', () => {
  if (file && !$('play').disabled) message(video.paused ? '一時停止中' : '再生中');
});
['play','pause','ended'].forEach(type => video.addEventListener(type, () => {
  syncPlay();
  if (file && !$('play').disabled) message(video.ended ? '再生が終了しました' : video.paused ? '一時停止中' : '再生中');
}));
video.addEventListener('ratechange', syncSpeed);
video.addEventListener('volumechange', syncVolume);
video.addEventListener('loadeddata', disableSubtitles);
function beginSeek() { if ($('seek').disabled || seeking) return; seeking = true; beforeSeekPlaying = !video.paused; video.pause(); }
function finishSeek() {
  if (!seeking) return;
  seeking = false;
  seekTo(Number($('seek').value));
  if (beforeSeekPlaying) play();
}
$('seek').addEventListener('pointerdown', beginSeek);
$('seek').addEventListener('input', () => { if (seeking) syncTime(); else seekTo(Number($('seek').value)); });
$('seek').addEventListener('change', finishSeek);
window.addEventListener('pointerup', finishSeek);
window.addEventListener('pointercancel', finishSeek);
window.addEventListener('blur', finishSeek);
function wheelArea(id, action) {
  const steps = wheelAccumulator();
  $(id).addEventListener('wheel', e => { e.preventDefault(); e.stopPropagation(); showControls(); const n = steps(e); if (n) action(n); }, {passive:false});
}
wheelArea('volumeArea', n => setVolume(video.volume * 100 + n * 5));
wheelArea('speedArea', n => setSpeed(Math.round((video.playbackRate + n * .1) * 10) / 10));
wheelArea('seek', n => seekRelative(n * 5));
function toggleFullscreen() { return fullscreen.toggle(); }
$('fullscreen').addEventListener('click', toggleFullscreen);
function closeDialog() { $('dialog').close(); showControls(); }
function dialog(title, build) {
  $('dialogTitle').textContent = title;
  $('dialogBody').replaceChildren();
  build($('dialogBody'));
  if (!$('dialog').open) $('dialog').showModal();
  showControls();
}
function paragraph(parent, text, tag = 'p') { const p = document.createElement(tag); p.textContent = text; parent.append(p); return p; }
function option(parent, text, action, disabled = false, active = false) {
  const button = document.createElement('button'); button.className = 'menu-option'; button.textContent = text; button.disabled = disabled;
  button.classList.toggle('active',active); button.addEventListener('click', () => { closeDialog(); action(); }); parent.append(button);
}
$('closeDialog').addEventListener('click', closeDialog);
$('dialog').addEventListener('click', e => { if (e.target === $('dialog')) { const r = e.target.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDialog(); } });
$('fileMenu').addEventListener('click', () => dialog('ファイル', body => {
  option(body,'動画を開く',pickFile);
  option(body,'動画の情報',showInfo,!video.videoWidth);
  option(body,'動画を閉じる',() => { releaseMedia(); message('動画を選択してください'); },!file);
}));
$('playMenu').addEventListener('click', () => dialog('再生', body => {
  option(body,video.paused ? '再生' : '一時停止',togglePlay,$('play').disabled);
  option(body,'5秒戻る',() => seekRelative(-5),!video.videoWidth);
  option(body,'5秒進む',() => seekRelative(5),!video.videoWidth);
  option(body,'先頭へ',() => seekTo(0),!video.videoWidth);
  option(body,'再生速度',showSpeed);
}));
$('viewMenu').addEventListener('click', () => dialog('表示', body => {
  option(body,'画面内に収める',() => { fit = 'contain'; applyView(); },false,fit === 'contain');
  option(body,'画面いっぱい（クロップ）',() => { fit = 'cover'; applyView(); },false,fit === 'cover');
  option(body,'右に90度回転',() => { rotation = (rotation + 90) % 360; applyView(); });
  option(body,'左右反転',() => { flip = !flip; applyView(); },false,flip);
  option(body,'表示をリセット',resetView);
  option(body,'全画面／解除',toggleFullscreen);
}));
function showSpeed() {
  if ($('dialog').open) $('dialog').close();
  hideControlsForSpeed();
  speedOverlay.begin(video.playbackRate);
  speedOverlay.end();
}
$('speedMenu').addEventListener('click', showSpeed);
function showInfo() { dialog('動画の情報', body => {
  const dl = document.createElement('dl');
  for (const [label,value] of [['ファイル名',file?.name || '—'],['解像度',`${video.videoWidth} × ${video.videoHeight}`],['再生時間',time(video.duration)]]) { paragraph(dl,label,'dt'); paragraph(dl,value,'dd'); }
  body.append(dl);
}); }
$('help').addEventListener('click', () => dialog('VideoPlayer', body => {
  paragraph(body,'iPhoneのローカル動画プレーヤー・検証版 0.0.3');
  paragraph(body,'「動画を開く」からファイルを選び、再生ボタンをタップします。音量と速度は下部で隣り合って操作できます。時刻をタップすると残り時間に切り替わります。');
  paragraph(body,'Safariの共有メニューから「ホーム画面に追加」するとアプリとして起動できます。初回はオンラインで開いてください。');
  paragraph(body,'動画を開いて横向きにすると自動で全画面になります。縦向きへ戻すと解除します。全画面では映像をタップすると固定の操作列が2秒間現れます。映像の右半分を上へスワイプすると速度が上がり、下へスワイプすると下がります。');
  paragraph(body,'速度調整では右側に縦スライダーと倍率だけが重なって表示され、メニューや操作列は開きません。速度アイコンからも表示でき、縦スライダーを直接ドラッグできます。指を離すと約1秒で消えます。');
  paragraph(body,'ホーム画面から起動すると全画面でも独自のスワイプ操作を使えます。Safari標準の動画全画面ではiOSの操作が優先されます。');
  paragraph(body,'動画はアップロードせず、端末内で再生します。次回起動時はファイルを選び直してください。再生位置・設定の保存はまだありません。');
  paragraph(body,'再生形式・HDR表示・GPU処理はSafariに依存します。アプリから音量を変更できない端末では本体ボタンを使ってください。字幕の無効化は実機確認が必要です。');
  paragraph(body,`オフライン起動：${$('player').dataset.offline || '準備中'}。撮影は回転・反転前の元フレームをPNGで保存します。保存先や同名処理はiOSが決定します。`);
}));
async function capture() {
  if (!file || video.readyState < 2 || captureBusy) return;
  const sourceFile = file, epoch = generation, ticket = ++captureGeneration;
  captureBusy = true; $('capture').disabled = true;
  const canvas = document.createElement('canvas');
  // A bounded verification path; no unbounded 8K canvas allocation.
  if (video.videoWidth * video.videoHeight > 16777216) { captureBusy = false; $('capture').disabled = false; message('検証版の撮影上限は約1600万画素です。',true); return; }
  canvas.width = video.videoWidth; canvas.height = video.videoHeight;
  const position = video.currentTime;
  try {
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('canvas');
    ctx.drawImage(video,0,0);
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
    if (epoch !== generation || ticket !== captureGeneration) return;
    if (!blob) throw new Error('encode');
    const imageFile = new File([blob],captureName(sourceFile.name,position,crypto.randomUUID()),{type:'image/png'});
    // A separate tap retains iOS user activation for sharing after async encoding.
    captureAbort?.abort(); captureAbort = new AbortController();
    const captureSignal = captureAbort.signal;
    dialog('フレームを保存', body => {
      paragraph(body,'PNG画像を準備しました。保存ボタンをタップしてください。');
      const save = document.createElement('button'); save.className = 'primary'; save.textContent = '画像を保存／共有';
      save.addEventListener('click', async () => {
        if (epoch !== generation) return;
        try {
          if (navigator.canShare?.({files:[imageFile]})) await navigator.share({files:[imageFile]});
          else {
            const url = URL.createObjectURL(blob); downloads.add(url);
            const a = document.createElement('a'); a.href = url; a.download = imageFile.name; document.body.append(a); a.click(); a.remove();
            setTimeout(() => { URL.revokeObjectURL(url); downloads.delete(url); },30000);
          }
          if (epoch === generation) closeDialog();
        } catch (error) { if (error.name !== 'AbortError') message('画像を保存できませんでした。',true); }
      },{signal:captureSignal}); body.append(save);
    });
  } catch { if (epoch === generation) message('この動画のフレームを撮影できません。',true); }
  finally { canvas.width = 0; canvas.height = 0; if (epoch === generation && ticket === captureGeneration) { captureBusy = false; $('capture').disabled = false; } }
}
$('capture').addEventListener('click', capture);
document.addEventListener('keydown', e => {
  if ($('dialog').open || e.target.matches('input,select,textarea,[contenteditable]')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const actions = {' ':togglePlay,ArrowLeft:() => seekRelative(-5),ArrowRight:() => seekRelative(5),ArrowUp:() => setVolume(video.volume*100+5),ArrowDown:() => setVolume(video.volume*100-5),m:() => {video.muted=!video.muted;syncVolume();},f:toggleFullscreen,Home:() => seekTo(0),End:() => seekTo(video.duration),Escape:() => {if(expanded) toggleFullscreen();}};
  if (actions[e.key]) { e.preventDefault(); actions[e.key](); }
});
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files.length === 1) openFile(e.dataTransfer.files[0]); else message('一度に開ける動画は1本です。',true); });
window.addEventListener('pagehide', () => { cancelSwipe(); hudPointer = null; clearTimeout(panelTimer); clearTimeout(orientationTimer); controlPointers.clear(); video.pause(); for (const url of downloads) URL.revokeObjectURL(url); downloads.clear(); });
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js').then(async registration => {
    await navigator.serviceWorker.ready;
    $('player').dataset.offline = '準備完了（この端末で機内モードを確認してください）';
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => { if (worker.state === 'installed' && navigator.serviceWorker.controller) message('更新があります。再生終了後にアプリを開き直してください。'); });
    });
  }).catch(() => { $('player').dataset.offline = '準備できませんでした'; });
} else $('player').dataset.offline = 'HTTPS接続が必要です';

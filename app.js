import {clamp, time, times, wheelAccumulator, captureName} from './core.js';
import {createFullscreenController, createLandscapeController} from './fullscreen.js';
import {createMediaGestures} from './gestures.js';
import {createSpeedOverlay, createTransientOverlay, levelSpeed} from './speed-overlay.js';
import {createControls} from './controls.js';
import {createResumeStore,createResumeSession} from './resume.js';
import {createRateScheduler} from './rate-control.js';
import {createLastVideoStore,createLaunchRestore} from './last-video.js';
const $ = id => document.getElementById(id);
const video = $('video');
let brightness=100,resumeSession=null,lastPositionSave=0;
const videoEvents=new AbortController();
const resumeStore=createResumeStore({onError:()=>message('再生位置を端末内に保存できません。ブラウザーの保存設定や空き容量を確認してください。',true)});
const lastVideoStore=createLastVideoStore({scope:new URL('./',window.location.href).pathname});
const launchRestore=createLaunchRestore({
  load:options=>lastVideoStore.load(options),
  onRestore:saved=>openFile(saved,{restored:true}),
  onEmpty:()=>restoreStatus(''),
  onError:()=>restoreStatus('前回の動画を読み込めません。動画を選び直してください。',true)
});
const rates=createRateScheduler({apply:applySpeed,preview:renderSpeed});
let mediaUrl = null, file = null, generation = 0, opening = null;
let seeking = false, beforeSeekPlaying = false, remaining = false, expanded = false, captureBusy = false;
let captureGeneration = 0, captureAbort = null;
let rotation = 0, flip = false, fit = 'contain';
const downloads = new Set();
const playbackButtons = ['play','back','forward','capture'];
let orientationTimer = null, suppressStageClickUntil = 0;
const controlPointers = new Set();
const controls=createControls({
  render:visible=>{
    $('player').classList.toggle('controls-visible',visible);
    if(!visible&&$('dialog').open&&$('dialog').dataset.menu==='true')$('dialog').close();
  },
  isBusy:()=>$('dialog').open&&$('dialog').dataset.menu!=='true'||seeking||controlPointers.size||swipe.tracking||hudPointer!==null
});
const standalone = () => navigator.standalone === true || window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
const fullscreen = createFullscreenController({
  document, player:$('player'), video, standalone,
  onChange: state => {
    const entering = !expanded && state.active;
    expanded = state.active;
    $('player').classList.toggle('expanded',expanded);
    $('fullscreen').setAttribute('aria-label',expanded ? '全画面を解除' : '全画面');
    $('fullscreen').setAttribute('aria-pressed',String(expanded));
    controls.enable(expanded||!!file&&video.videoWidth>0);
    if (entering) controls.hide();
    else if(!expanded) controls.show();
    if (expanded && $('dialog').open) showControls();
  },
  onFallback: () => message('画面内で全画面表示中。Safariのバーを隠し、右スワイプ操作を使うにはホーム画面から起動してください。')
});
function showControls() {
  controls.show();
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
  controls.hide();
}
const brightnessOverlay=createTransientOverlay({render:({visible,value})=>{
  $('brightnessHud').hidden=!visible;
  if(value===null)return;
  $('brightnessHudValue').textContent=`${Math.round(value)}%`;
  $('brightnessHud').classList.toggle('is-low',value<18);
  $('brightnessHudFill').style.transform=`scaleY(${clamp(value,0,100)/100})`;
  $('brightnessHudInput').value=value;
  $('brightnessHudInput').setAttribute('aria-valuetext',`${Math.round(value)}パーセント`);
}});
const seekOverlay=createTransientOverlay({render:({visible,value})=>{
  $('seekHud').hidden=!visible;
  if(value===null)return;
  $('seekHudTime').textContent=time(value.target);
  $('seekHudDelta').textContent=`${value.delta>=0?'+':'−'}${Math.abs(value.delta).toFixed(1)}秒`;
}});
function hideOverlays(){speedOverlay.hide();brightnessOverlay.hide();seekOverlay.hide();}
const swipe = createMediaGestures({
  getRate:() => video.playbackRate,
  setRate:setSpeed,
  getBrightness:()=>brightness,
  setBrightness,
  getPosition:()=>video.currentTime,
  getDuration:()=>video.duration,
  onStart:kind=>{
    hideControlsForSpeed();hideOverlays();
    if(kind==='speed')speedOverlay.begin(video.playbackRate);
    else if(kind==='brightness')brightnessOverlay.begin(brightness);
    else seekOverlay.begin({target:video.currentTime,delta:0});
  },
  onSeekPreview:value=>seekOverlay.update(value),
  onSeekCommit:seekTo,
  onEnd:(kind,{cancelled})=>{
    if(cancelled){if(kind==='speed'){rates.cancel();syncSpeed();}hideOverlays();return;}
    if(kind==='speed')rates.flush();
    ({speed:speedOverlay,brightness:brightnessOverlay,seek:seekOverlay})[kind].end();
  }
});
function cancelSwipe() {
  if (swipe.cancel()) suppressStageClickUntil = performance.now() + 700;
  hideOverlays();
}
function finishSwipe(event) {
  if (swipe.finish(event.pointerId)) suppressStageClickUntil = performance.now() + 700;
}
$('stage').addEventListener('pointerdown',event => {
  if (event.target.closest('#speedHud,#brightnessHud,#seekHud,#resumePlay')) return;
  if (!event.isPrimary) { cancelSwipe(); return; }
  suppressStageClickUntil=0;
  const rect = $('stage').getBoundingClientRect();
  if (swipe.start({id:event.pointerId,x:event.clientX,y:event.clientY,left:rect.left,width:rect.width,height:rect.height,pointerType:event.pointerType,primary:event.isPrimary},!!file && !$('play').disabled)) {
    $('stage').setPointerCapture(event.pointerId);
  }
});
$('stage').addEventListener('pointermove',event => {
  if (event.target.closest('#speedHud,#brightnessHud,#seekHud,#resumePlay')) return;
  if (swipe.move({id:event.pointerId,x:event.clientX,y:event.clientY})) { event.preventDefault(); event.stopPropagation(); }
},{passive:false});
$('stage').addEventListener('pointerup',finishSwipe);
$('stage').addEventListener('pointercancel',cancelSwipe);
$('stage').addEventListener('lostpointercapture',() => { if (swipe.tracking) cancelSwipe(); });
let hudPointer = null;
let activeHud=null;
$('speedHud').addEventListener('pointerdown',event => {
  event.stopPropagation(); hudPointer = event.pointerId;
  activeHud=speedOverlay;
  hideControlsForSpeed(); speedOverlay.begin(video.playbackRate);
});
$('brightnessHud').addEventListener('pointerdown',event=>{
  event.stopPropagation();hudPointer=event.pointerId;activeHud=brightnessOverlay;
  hideControlsForSpeed();brightnessOverlay.begin(brightness);
});
$('speedHudInput').addEventListener('input',event => setSpeed(levelSpeed(Number(event.target.value) / 1000)));
$('brightnessHudInput').addEventListener('input',event=>setBrightness(Number(event.target.value)));
window.addEventListener('pointerup',event => {
  if (hudPointer === event.pointerId) { hudPointer = null; if(activeHud===speedOverlay)rates.flush();activeHud?.end(); activeHud=null; }
});
window.addEventListener('pointercancel',event => {
  if (hudPointer === event.pointerId) { hudPointer = null; if(activeHud===speedOverlay){rates.cancel();syncSpeed();}activeHud?.hide();activeHud=null; }
});
$('speedHudInput').addEventListener('keydown',event => { event.stopPropagation(); speedOverlay.begin(video.playbackRate); });
$('speedHudInput').addEventListener('keyup',() => {rates.flush();speedOverlay.end();});
$('brightnessHudInput').addEventListener('keydown',event=>{event.stopPropagation();brightnessOverlay.begin(brightness);});
$('brightnessHudInput').addEventListener('keyup',()=>brightnessOverlay.end());
document.addEventListener('pointerdown',event => {
  if (!event.isPrimary && event.pointerType === 'touch') cancelSwipe();
  if (event.target.closest('.panel,.topbar')||event.target.closest('#dialog')&&$('dialog').dataset.menu==='true') { controlPointers.add(event.pointerId); showControls(); }
});
window.addEventListener('pointerup',event => { if (controlPointers.delete(event.pointerId)) showControls(); });
window.addEventListener('pointercancel',event => { controlPointers.delete(event.pointerId); });
window.addEventListener('blur',() => { cancelSwipe(); hudPointer = null;activeHud=null; controlPointers.clear(); });
document.addEventListener('keydown',showControls);
function message(text, error = false) { $('notice').textContent = text; $('notice').classList.toggle('error', error); }
function restoreStatus(text,error=false){$('restoreStatus').textContent=text;$('restoreStatus').hidden=!text;$('restoreStatus').classList.toggle('error',error);}
function storageError(error){restoreStatus(error.name==='QuotaExceededError'?'空き容量不足で次回起動用に保存できません。次回は動画を選び直してください。':'次回起動用に保存できません。次回は動画を選び直してください。',true);}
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
  renderSpeed(rates.pending??video.playbackRate);
}
function renderSpeed(value){
  $('speed').value=Math.min(value,4);$('speedValue').textContent=`${Number(value.toFixed(2))}×`;speedOverlay.update(value);
}
function setSpeed(value){rates.set(value);}
function applySpeed(value){
  applyNativeRate(clamp(value,.1,10));
}
function applyNativeRate(value){
  try {
    if(video.playbackRate!==value)video.playbackRate=value;
    if('preservesPitch' in video)video.preservesPitch=true;
    syncSpeed();
  } catch { syncSpeed(); message('この端末では指定した再生速度を使えません。', true); }
}
function setBrightness(value) {
  brightness=clamp(value,0,100);
  // Shade only the video region; controls/HUDs and source-frame captures stay clear.
  $('brightnessShade').style.opacity=String(1-brightness/100);
  $('brightness').value=brightness;
  $('brightnessValue').textContent=`${Math.round(brightness)}%`;
  brightnessOverlay.update(brightness);
}
setBrightness(100);
function disableSubtitles() { for (const track of video.textTracks) track.mode = 'disabled'; }
function bindVideoEvents(){
  const signal=videoEvents.signal;
  video.textTracks.addEventListener('addtrack',disableSubtitles,{signal});
  video.textTracks.addEventListener('change',()=>{if([...video.textTracks].some(t=>t.mode!=='disabled'))disableSubtitles();},{signal});
  video.addEventListener('timeupdate',()=>{syncTime();if(performance.now()-lastPositionSave>=2000)checkpoint();},{signal});
  video.addEventListener('durationchange',syncTime,{signal});
  video.addEventListener('seeked',()=>{checkpoint();if(file&&!$('play').disabled)message(video.paused?'一時停止中':'再生中');},{signal});
  for(const type of ['play','pause','ended'])video.addEventListener(type,()=>{
    if(type==='play')$('resumePlay').hidden=true;
    syncPlay();if(type!=='play')checkpoint();
    if(file&&!$('play').disabled)message(video.ended?'再生が終了しました':video.paused?'一時停止中':'再生中');
  },{signal});
  video.addEventListener('ratechange',syncSpeed,{signal});
  video.addEventListener('loadeddata',disableSubtitles,{signal});
}
bindVideoEvents();
function checkpoint(){
  if(!resumeSession||video.seeking)return;
  lastPositionSave=performance.now();
  resumeSession.save({position:video.currentTime,duration:video.duration,completed:video.ended}).catch(()=>message('再生位置を保存できませんでした。',true));
}
async function play() {
  if (!$('play').disabled) {
    const epoch = generation;
    try {
      await video.play();
      if (epoch === generation) message('再生中');
    } catch (error) {
      if (epoch !== generation || error.name === 'AbortError') return;
      if(error.name==='NotAllowedError'){$('resumePlay').hidden=false;showControls();}
      message(error.name === 'NotAllowedError' ? '再生ボタンをタップして開始してください。' : '再生できません。別の動画を開いてください。', error.name !== 'NotAllowedError');
    }
  }
}
function togglePlay() { if (file && !$('play').disabled) video.paused ? play() : video.pause(); }
function seekTo(value) { if (Number.isFinite(video.duration) && video.videoWidth) video.currentTime = clamp(value, 0, video.duration); }
function seekRelative(delta) { seekTo(video.currentTime + delta); }
function resetView() { rotation = 0; flip = false; fit = 'contain'; setBrightness(100);applyView(); }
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
  checkpoint();resumeSession?.close();resumeSession=null;rates.cancel();
  generation++;
  cancelSwipe();
  hudPointer = null;
  activeHud=null;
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
  $('player').classList.remove('media-ready');
  controls.enable(expanded);
  $('empty').hidden = false;
  $('resumePlay').hidden=true;
  $('fileName').textContent = 'VideoPlayer';
  syncPlay(); syncTime();
}
function openFile(selected,{restored=false}={}) {
  if (!selected) return;
  launchRestore.cancel();
  releaseMedia({keepFullscreen:true});
  resetView();
  file = selected;
  const epoch = generation;
  const controller = new AbortController();
  opening = controller;
  if(!restored){
    restoreStatus('次回起動用の動画を準備中…');
    // Invalidate the older copy before attempting to save a new video. A
    // failed replacement must not reopen a different older movie on launch.
    lastVideoStore.clear().catch(error=>{if(epoch===generation)storageError(error);});
  }else restoreStatus('前回の動画を端末内から読み込みました。');
  const session=createResumeSession({file:selected,store:resumeStore,signal:controller.signal,onError:()=>message('この動画の再生位置を保存・復元できません。',true)});
  resumeSession=session;
  const on = (name, fn) => video.addEventListener(name, () => { if (epoch === generation) fn(); }, {signal:controller.signal});
  mediaUrl = URL.createObjectURL(selected);
  message('動画を読み込んでいます…');
  $('fileName').textContent = selected.name;
  applySpeed(1);
  on('loadedmetadata', async () => {
    disableSubtitles();
    if (!video.videoWidth || !Number.isFinite(video.duration)) { fail('映像を読み込めません。対応する動画を開いてください。'); return; }
    // load() resets playbackRate to defaultPlaybackRate; new files start at 1x.
    applySpeed(1);
    let saved;
    try{saved=await session.restore(video.duration);}catch{return;}
    if(epoch!==generation||controller.signal.aborted)return;
    const position=saved??0;
    try{if(position>0)video.currentTime=position;}catch{message('保存した位置へ移動できませんでした。',true);}
    session.activate();
    if(!restored){
      restoreStatus('次回起動用の動画を保存中…');
      lastVideoStore.save(selected,{signal:controller.signal}).then(saved=>{
        if(epoch===generation&&!controller.signal.aborted)restoreStatus(saved?'次回起動用に保存済み':'次回起動用の保存が別の操作で更新されました。');
      }).catch(error=>{if(epoch===generation&&!controller.signal.aborted)storageError(error);});
    }
    $('stage').classList.add('loaded'); $('empty').hidden = true;
    $('player').classList.add('media-ready');controls.enable(true);showControls();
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
function pickFile() { launchRestore.cancel();$('file').value = ''; $('file').click(); }
$('file').addEventListener('change', () => openFile($('file').files[0]));
['open','openEmpty'].forEach(id => $(id).addEventListener('click', pickFile));
$('play').addEventListener('click', togglePlay);
$('resumePlay').addEventListener('click',play);
$('back').addEventListener('click', () => seekRelative(-5));
$('forward').addEventListener('click', () => seekRelative(5));
$('brightness').addEventListener('input', e => setBrightness(e.target.value));
$('brightnessValue').addEventListener('click',()=>setBrightness(100));
$('brightnessMenu').addEventListener('click',()=>{hideControlsForSpeed();brightnessOverlay.begin(brightness);brightnessOverlay.end();});
$('speed').addEventListener('input', e => setSpeed(e.target.value));
$('speed').addEventListener('change',()=>rates.flush());
$('speedValue').addEventListener('click', () => setSpeed(1));
$('time').addEventListener('click', () => { remaining = !remaining; syncTime(); });
$('stage').addEventListener('click', e => {
  if (e.target !== video && e.target !== $('stage')) return;
  if (e.detail !== 0 && performance.now() < suppressStageClickUntil) {
    suppressStageClickUntil = 0; e.preventDefault(); e.stopPropagation(); return;
  }
  hideOverlays();
  controls.toggle();
});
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
wheelArea('brightnessArea', n => setBrightness(brightness + n * 5));
wheelArea('speedArea', n => setSpeed(Math.round((video.playbackRate + n * .1) * 10) / 10));
wheelArea('seek', n => seekRelative(n * 5));
function toggleFullscreen() { return fullscreen.toggle(); }
$('fullscreen').addEventListener('click', toggleFullscreen);
function closeDialog() { $('dialog').close(); showControls(); }
function dialog(title, build) {
  $('dialogTitle').textContent = title;
  $('dialogBody').replaceChildren();
  build($('dialogBody'));
  $('dialog').dataset.menu=$('dialogBody').querySelector('.menu-option')?'true':'false';
  if (!$('dialog').open) $('dialog').showModal();
  showControls();
}
function paragraph(parent, text, tag = 'p') { const p = document.createElement(tag); p.textContent = text; parent.append(p); return p; }
function option(parent, text, action, disabled = false, active = false) {
  const button = document.createElement('button'); button.className = 'menu-option'; button.textContent = text; button.disabled = disabled;
  button.classList.toggle('active',active); button.addEventListener('click', () => { closeDialog(); action(); }); parent.append(button);
}
$('closeDialog').addEventListener('click', closeDialog);
$('dialog').addEventListener('click', e => { if (e.target === $('dialog')) { const r = e.target.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {closeDialog();controls.hide();} } });
$('fileMenu').addEventListener('click', () => dialog('ファイル', body => {
  option(body,'動画を開く',pickFile);
  option(body,'動画の情報',showInfo,!video.videoWidth);
  option(body,'動画を閉じる（自動再開も解除）',() => {
    launchRestore.cancel();releaseMedia();message('動画を選択してください');
    restoreStatus('次回起動用の保存を解除中…');
    const epoch=generation;
    lastVideoStore.clear().then(()=>{if(epoch===generation)restoreStatus('次回起動時の自動再開を解除しました。');}).catch(error=>{if(epoch===generation)storageError(error);});
  },!file);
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
  paragraph(body,'iPhoneのローカル動画プレーヤー・検証版 0.0.7');
  paragraph(body,'「動画を開く」からファイルを選び、再生ボタンをタップします。明るさと速度は下部で隣り合って操作できます。明るさの数値をタップすると100%へ戻します。時刻をタップすると残り時間に切り替わります。');
  paragraph(body,'Safariの共有メニューから「ホーム画面に追加」するとアプリとして起動できます。初回はオンラインで開いてください。');
  paragraph(body,'動画を開いて横向きにすると自動で全画面になります。縦向きへ戻すと解除します。映像をタップすると操作列を表示／即座に非表示に切り替え、操作がなければ2秒で隠します。再生／停止は操作列のボタンを使います。');
  paragraph(body,'映像の左半分を上下にスワイプすると映像の明るさ、右半分では速度を調整します。左には太陽マークの縦スライダーが表示されます。左右へのスワイプは距離に応じたシークです。移動先と秒数が表示され、指を離すと移動します。途中で指の方向を変えても別の操作には切り替わりません。');
  paragraph(body,'速度調整では右側に縦スライダーと倍率だけが重なって表示され、メニューや操作列は開きません。速度アイコンからも表示でき、縦スライダーを直接ドラッグできます。指を離すと約1秒で消えます。');
  paragraph(body,'ホーム画面から起動すると全画面でも独自のスワイプ操作を使えます。Safari標準の動画全画面ではiOSの操作が優先されます。');
  paragraph(body,'最後に開いた動画を1本だけ端末内にコピーして保存し、次回起動時に前回位置から自動で読み込み・再生を試みます。iPhoneが自動再生を制限した場合は中央の再生ボタンをタップしてください。音声を消して自動再生する処理は行いません。保存中は下部へ表示します。「次回起動用に保存済み」を確認してから終了してください。');
  paragraph(body,'動画はアップロードしません。保存には元動画とは別に端末の空き容量が必要です。保存できなかった場合やサイトデータが削除された場合は動画を選び直してください。ファイルメニューの「動画を閉じる（自動再開も解除）」でアプリ内のコピーを削除できます。元の動画は変更・削除しません。別の動画を開くと以前のコピーは置き換わります。');
  paragraph(body,'位置は再生中約2秒ごとと一時停止・切替・閉じる時にこの端末へ保存します。最後まで再生した動画は次回先頭からです。設定の保存はまだありません。');
  paragraph(body,'明るさは映像だけを暗くする0〜100%の調整です。本体の画面輝度は変更しません。初期値100%で、別の動画を開いた時や表示リセットで100%に戻ります。操作ボタンや撮影画像の明るさは変わりません。Safari標準の動画全画面では反映されないため、ホーム画面のアイコンから起動してください。');
  paragraph(body,'音量調整・ミュートはアプリ内にありません。音量はiPhone本体のボタンで調整してください。音声はすべての速度で標準出力を使い、速度変更のために動画を読み直しません。');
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
  const actions = {' ':togglePlay,ArrowLeft:() => seekRelative(-5),ArrowRight:() => seekRelative(5),ArrowUp:() => setBrightness(brightness+5),ArrowDown:() => setBrightness(brightness-5),f:toggleFullscreen,Home:() => seekTo(0),End:() => seekTo(video.duration),Escape:() => {if(expanded) toggleFullscreen();}};
  if (actions[e.key]) { e.preventDefault(); actions[e.key](); }
});
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files.length === 1) openFile(e.dataTransfer.files[0]); else message('一度に開ける動画は1本です。',true); });
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')checkpoint();});
window.addEventListener('pageshow',event=>{
  syncSpeed();syncPlay();controls.enable(expanded||!!file&&video.videoWidth>0);
  if(event.persisted){if(file&&!$('play').disabled)play();else if(!file)launchRestore.start();}
});
window.addEventListener('pagehide', () => { launchRestore.cancel();checkpoint();rates.cancel();cancelSwipe(); hudPointer = null;activeHud=null;controls.dispose(); clearTimeout(orientationTimer); controlPointers.clear(); video.pause();for (const url of downloads) URL.revokeObjectURL(url); downloads.clear(); });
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
launchRestore.start();

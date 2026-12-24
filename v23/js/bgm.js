// Play the user-provided track, never synthesize or replace it.
(() => {
  const params = new URLSearchParams(location.search);
  const skipWelcome = params.has('interactionDebug') || params.get('skipWelcome') === '1';
  const audio = document.createElement('audio');
  audio.id = 'museum-bgm';
  audio.src = './assets/museum-bgm.mp3?v=1';
  audio.preload = 'metadata';
  audio.loop = true;
  audio.volume = .40;
  document.body.append(audio);

  const button = document.createElement('button');
  button.id = 'museum-bgm-toggle';
  button.type = 'button';
  button.hidden = true;
  button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 9v6h4l5 4V5L7 9z"/><g class="bgm-waves"><path d="M15 9a4 4 0 0 1 0 6M18 5.5a8.5 8.5 0 0 1 0 13"/></g><path class="bgm-muted" d="m16 9 5 6m0-6-5 6"/></svg><span><span class="bgm-cn"></span><small class="bgm-en" lang="en"></small></span>';
  document.body.append(button);

  let entered = false, allowed = true, pending = false;
  try { allowed = sessionStorage.getItem('zhou:bgm-off') !== '1'; } catch {}
  const save = () => { try { sessionStorage.setItem('zhou:bgm-off', allowed ? '0' : '1'); } catch {} };
  const sync = () => {
    const playing = !audio.paused && !audio.error;
    button.setAttribute('aria-pressed', String(playing));
    button.querySelector('.bgm-cn').textContent = playing ? '音乐开启' : '音乐关闭';
    button.querySelector('.bgm-en').textContent = playing ? 'Music on' : 'Music off';
    const label = playing ? '关闭背景音乐 / Turn music off' : '开启背景音乐 / Turn music on';
    button.setAttribute('aria-label', label);
    button.title = label;
    if (audio.error) {
      button.querySelector('.bgm-cn').textContent='音乐暂不可用';
      button.querySelector('.bgm-en').textContent='Audio unavailable';
    }
  };
  const start = () => {
    if (!entered || !allowed || pending || !audio.paused) return;
    pending = true;
    // Called synchronously on the entrance click, satisfying browser user activation.
    Promise.resolve(audio.play()).catch(() => {}).finally(() => {
      pending=false;
      if (!allowed) audio.pause();
      sync();
    });
  };
  const enter = () => {
    if (entered) return;
    entered = true;
    button.hidden = false;
    start();
  };
  button.addEventListener('click', event => {
    event.stopPropagation();
    if (!audio.paused || pending) {
      allowed = false;save();audio.pause();
    } else {
      allowed = true;save();start();
    }
    sync();
  });
  // Some browsers block unprompted audio for direct/deep links. Retry on the
  // next real gallery gesture, but never override a visitor's off choice.
  const retry = event => {
    if (event.target instanceof Node && button.contains(event.target)) return;
    if (entered && allowed && audio.paused) start();
  };
  document.addEventListener('pointerdown', retry, {passive:true,capture:true});
  document.addEventListener('keydown', retry, {capture:true});
  ['play','pause','ended','error'].forEach(event => audio.addEventListener(event,sync));
  window.addEventListener('museum:entered', enter, {once:true});
  if (skipWelcome) {
    if (window.__showroomReady) enter();
    else window.addEventListener('museum:ready', enter, {once:true});
  }
  sync();
})();

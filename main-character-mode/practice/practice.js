// Practice room: the same engine as in a call, fed by your own camera, plus a view of what the tracker sees.
(() => {
  const MCM = globalThis.__MCM, $ = (id) => document.getElementById(id);
  const landed = new Set();
  let state = null, pipe = null;

  const engine = (window.engine = new MCM.Engine({
    openTracker: () => new Promise((resolve) => {
      const frame = document.createElement('iframe');
      frame.src = '../tracker/tracker.html'; frame.title = 'Hand tracking'; frame.tabIndex = -1;
      frame.style.cssText = 'position:fixed;width:1px;height:1px;right:0;bottom:0;border:0;opacity:0;pointer-events:none';
      frame.addEventListener('load', () => { const { port1, port2 } = new MessageChannel(); frame.contentWindow.postMessage('mcm-tracker-port', location.origin, [port1]); resolve(port2); }, { once: true });
      document.body.append(frame);
    }),
  }));

  const cards = MCM.POWERS.map((p) => {
    const b = document.createElement('button'), text = document.createElement('span'), key = document.createElement('i');
    const add = (tag, t) => { const n = document.createElement(tag); n.textContent = t; text.append(n); };
    b.className = 'card'; b.type = 'button'; add('b', p.name); add('em', p.gesture); add('small', p.vanish + '.');
    key.className = 'key'; key.textContent = p.key; key.style.fontStyle = 'normal';
    b.append(MCM.gestureArt(p.id), text, key);
    b.addEventListener('click', () => engine.command({ type: 'power', id: p.id }));
    const li = document.createElement('li'); li.append(b); $('cards').append(li);
    return b;
  });

  engine.onGesture = (id) => {
    if (landed.has(id)) return;
    landed.add(id);
    const mark = document.createElement('i'); mark.className = 'done'; mark.style.fontStyle = 'normal'; mark.textContent = 'Got it';
    cards[MCM.powerById[id].index].append(mark);
    $('score').textContent = landed.size === 8 ? 'All 8 gestures landed' : `${landed.size} of 8 gestures landed`;
  };

  async function start() {
    $('start').disabled = true; $('problem').textContent = '';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
      const track = stream.getVideoTracks()[0];
      track.addEventListener('ended', () => { pipe?.end(); $('intro').hidden = false; $('start').disabled = false; $('problem').textContent = 'The camera stopped. Turn it on again to continue.'; });
      pipe = await engine.add(track);
      $('video').srcObject = new MediaStream([pipe.output]);
      $('intro').hidden = true;
    } catch (e) {
      $('start').disabled = false;
      $('problem').textContent = { NotAllowedError: 'Chrome blocked the camera. Click the camera icon in the address bar, allow it, then try again.', NotFoundError: 'No camera found. Plug one in, then try again.', NotReadableError: 'Another app is using the camera. Close it, then try again.' }[e.name] || `The camera could not start (${e.message}).`;
    }
  }

  function say(s) {
    const c = s.capture;
    if (!s.live) return 'Turn on your camera to begin.';
    if (c) return c.stage === 'blocked' ? 'Someone or something person-shaped is still in frame. Step fully out and try again.' : 'Keep out of frame until this finishes.';
    if (s.notice?.kind === 'error') return s.notice.text;
    if (!s.hasPlate) return 'First, save your room without you in it. That is what people see when you vanish.';
    if (s.phase === 'gone') return 'You are invisible. Use any power to come back.';
    if (s.stale) return 'Your camera or room has moved. Save the background again for a clean vanish.';
    if (s.tracker === 'loading') return 'Loading hand tracking. Shortcuts already work.';
    if (s.phase !== 'idle') return MCM.powerById[s.power].name + '!';
    return s.settings.gestures ? 'Ready. Pick a card and copy its gesture.' : 'Gestures are off. Click a card or press Alt+Shift+1 to 8.';
  }

  engine.on((s) => {
    const before = state; state = s;
    $('say').textContent = say(s);
    const c = s.capture;
    $('count').hidden = !c || c.stage === 'blocked';
    if (c) { $('num').textContent = c.stage === 'countdown' ? c.left : ''; $('countText').textContent = { countdown: 'Step out of frame', checking: 'Making sure the room is empty', recording: 'Hold on, saving the room' }[c.stage] || ''; }
    $('capture').disabled = !s.live || (!!c && c.stage !== 'blocked');
    $('capture').textContent = c?.stage === 'blocked' ? 'Try again' : s.hasPlate ? 'Save background again' : 'Save empty background';
    $('force').hidden = c?.stage !== 'blocked'; $('reset').hidden = s.phase !== 'gone';
    $('gestures').checked = s.settings.gestures; $('auto').value = String(s.settings.autoReturn);
    cards.forEach((b, i) => { b.dataset.on = String(s.power === MCM.POWERS[i].id); });
    $('charge').hidden = !s.hint;
    if (s.hint) { const p = MCM.powerById[s.hint.id]; $('chargeName').textContent = p.name; $('chargeBar').style.cssText = `width:${s.hint.progress * 100}%;background:${p.color}`; }
    if (before && JSON.stringify(before.settings) !== JSON.stringify(s.settings)) chrome.storage?.local.set({ settings: s.settings });
  });

  // Tracking dots, drawn on this page only.
  const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];
  const FACE = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
  engine.onTracked = (r) => {
    const c = $('overlay'), g = c.getContext('2d'); c.width = 960; c.height = 540;
    if (!$('skeleton').checked || state.capture) return;
    g.lineWidth = 3; g.lineCap = 'round';
    for (const hand of r.hands) {
      g.strokeStyle = '#ffd21f'; for (const b of BONES) { g.beginPath(); b.forEach((i) => g.lineTo(hand[i].x * 960, hand[i].y * 540)); g.stroke(); }
      g.fillStyle = '#fffaf0'; for (const p of hand) { g.beginPath(); g.arc(p.x * 960, p.y * 540, 4, 0, 7); g.fill(); }
    }
    if (r.face && state.phase === 'idle') { g.fillStyle = 'rgba(255,250,240,.7)'; for (const i of FACE) { g.beginPath(); g.arc(r.face[i * 3] * 960, r.face[i * 3 + 1] * 540, 2, 0, 7); g.fill(); } }
  };

  const on = (id, cmd) => $(id).addEventListener('click', () => engine.command(cmd));
  $('start').addEventListener('click', start);
  on('capture', { type: 'capture' }); on('force', { type: 'capture-force' }); on('cancel', { type: 'capture-cancel' }); on('reset', { type: 'reset' });
  $('gestures').addEventListener('change', (e) => engine.command({ type: 'settings', settings: { gestures: e.target.checked } }));
  $('auto').addEventListener('change', (e) => engine.command({ type: 'settings', settings: { autoReturn: Number(e.target.value) } }));
  addEventListener('keydown', (e) => { const cmd = MCM.commandForKey(e); if (cmd) { e.preventDefault(); engine.command(cmd); } });
  chrome.storage?.local.get({ settings: null }).then(({ settings }) => { if (settings) engine.command({ type: 'settings', settings }); });
})();

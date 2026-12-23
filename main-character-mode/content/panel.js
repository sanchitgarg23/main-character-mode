// Floating button and power picker shown over the call. Lives in a closed shadow root so the
// call's styles and this one's never touch. Only you can see it; it is not part of your video.
(() => {
  const MCM = globalThis.__MCM;
  const CSS = `
:host{all:initial}
*{box-sizing:border-box;margin:0}
.root{--ink:#16120e;--paper:#fffaf0;--sun:#ffd21f;font:500 13px/1.35 "Avenir Next","Segoe UI",system-ui,sans-serif;color:var(--ink)}
.display{font-family:Impact,Haettenschweiler,"Arial Narrow Bold",sans-serif;font-weight:400;text-transform:uppercase;letter-spacing:.02em}
button,select{font:inherit;color:inherit;cursor:pointer}
button:focus-visible,select:focus-visible,input:focus-visible+span{outline:3px solid #1467ff;outline-offset:2px}
.fab{position:fixed;width:58px;height:58px;padding:0;border:0;background:none;z-index:2147483646;touch-action:none;filter:drop-shadow(0 3px 0 rgba(22,18,14,.55))}
.fab svg{width:100%;height:100%;display:block;overflow:visible}
.fab .ring{fill:none;stroke-width:7;stroke-linecap:round;transform:rotate(-90deg);transform-origin:50px 50px;transition:stroke-dashoffset .08s linear}
.fab .burst{fill:var(--sun);stroke:var(--ink);stroke-width:5;stroke-linejoin:round;transition:fill .2s}
.fab[data-phase=gone] .burst{fill:var(--paper);stroke-dasharray:7 7}
.panel{position:fixed;width:348px;max-height:calc(100vh - 24px);overflow:auto;background:var(--paper);border:3px solid var(--ink);border-radius:4px;box-shadow:6px 6px 0 rgba(22,18,14,.6);z-index:2147483646}
.panel[hidden]{display:none}
.head{background:var(--sun);border-bottom:3px solid var(--ink);padding:9px 12px 8px;display:flex;justify-content:space-between;align-items:center;font-size:21px;line-height:1}
.head button{border:0;background:none;font-size:15px;padding:4px 6px;text-decoration:underline;text-underline-offset:3px}
.say{padding:10px 12px;border-bottom:2px solid var(--ink);display:grid;gap:8px}
.say.warn{background:#ffe3d6}
.big{border:2.5px solid var(--ink);background:var(--ink);color:var(--paper);border-radius:3px;padding:9px 12px;font-weight:700}
.big:hover{background:#3a2f24}
.row{display:flex;gap:14px;flex-wrap:wrap}
.link{border:0;background:none;padding:0;text-decoration:underline;text-underline-offset:3px;font-weight:600}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:12px}
.power{position:relative;border:2.5px solid var(--ink);border-radius:3px;background:var(--paper);padding:0;overflow:hidden;text-align:left;display:flex;flex-direction:column}
.power svg{width:100%;display:block;border-bottom:2.5px solid var(--ink)}
.power b{padding:4px 5px 5px;font-weight:700;font-size:11.5px;line-height:1.15}
.power i{position:absolute;top:0;left:0;background:var(--ink);color:var(--paper);font-style:normal;font-size:12px;line-height:1;padding:3px 5px}
.power:hover,.power:focus-visible{transform:translate(-1px,-2px);box-shadow:3px 4px 0 var(--ink)}
.power[data-on=true]{outline:4px solid var(--ink);outline-offset:-1px}
.power:disabled{opacity:.42;cursor:default;transform:none;box-shadow:none}
.how{padding:0 12px 12px;min-height:46px}
.foot{border-top:2px solid var(--ink);padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:10px}
.foot select{border:2px solid var(--ink);border-radius:3px;background:var(--paper);padding:3px 4px}
.toggle{display:flex;align-items:center;gap:7px;cursor:pointer;font-weight:600}
.toggle input{position:absolute;opacity:0}
.toggle span{width:36px;height:20px;border:2.5px solid var(--ink);border-radius:20px;background:var(--paper);position:relative}
.toggle span::after{content:"";position:absolute;inset:2px auto 2px 2px;width:11px;border-radius:50%;background:var(--ink);transition:transform .15s}
.toggle input:checked+span{background:var(--sun)}
.toggle input:checked+span::after{transform:translateX(16px)}
.count{position:fixed;inset:0;display:grid;place-content:center;justify-items:center;gap:6px;background:rgba(22,18,14,.72);color:var(--paper);z-index:2147483647;text-align:center}
.count[hidden]{display:none}
.count strong{font-size:min(46vh,420px);line-height:.95;color:var(--sun)}
.count p{font-size:min(7vh,56px);line-height:1.1;max-width:18ch}
.count button{margin-top:14px;border:2px solid var(--paper);background:none;color:var(--paper);border-radius:3px;padding:8px 16px;font-size:16px}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}`;

  const h = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    if (props.dataset) Object.assign(n.dataset, props.dataset);
    n.append(...kids.filter((k) => k != null)); return n;
  };

  MCM.captureText = (c) => ({ countdown: 'Step out of frame', checking: 'Making sure the room is empty', recording: 'Hold on, saving the room', blocked: 'Someone still seems to be in frame' }[c.stage]);

  // send(cmd): to the engine. store: { pos } saved position. onMove(pos), onPractice(): callbacks.
  MCM.createPanel = ({ send, pos, onMove, onPractice }) => {
    const host = document.createElement('div'), shadow = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet(); sheet.replaceSync(CSS); shadow.adoptedStyleSheets = [sheet];
    const s = MCM.svg, LEN = 2 * Math.PI * 46;

    const ring = s('circle', { class: 'ring', cx: 50, cy: 50, r: 46, 'stroke-dasharray': LEN, 'stroke-dashoffset': LEN });
    const burst = s('path', { class: 'burst', d: MCM.starPath });
    const fab = h('button', { className: 'fab', type: 'button', title: 'Main Character Mode (Alt+Shift+P)' }, s('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }, burst, ring));
    fab.setAttribute('aria-label', 'Main Character Mode powers'); fab.setAttribute('aria-expanded', 'false');

    const say = h('div', { className: 'say' }); say.setAttribute('role', 'status');
    const how = h('p', { className: 'how' });
    const HOW = 'Point at a power to see its gesture. Click to use it now.';
    const tiles = MCM.POWERS.map((p) => {
      const b = h('button', { className: 'power', type: 'button' }, MCM.gestureArt(p.id), h('b', { textContent: p.name }), h('i', { className: 'display', textContent: p.key }));
      b.setAttribute('aria-label', `${p.name}. Gesture: ${p.gesture}. Shortcut Alt Shift ${p.key}`);
      b.addEventListener('click', () => send({ type: 'power', id: p.id }));
      const show = () => { how.replaceChildren(h('strong', { textContent: p.gesture + '. ' }), p.vanish + '.'); };
      b.addEventListener('pointerenter', show); b.addEventListener('focus', show);
      return b;
    });
    how.textContent = HOW;
    const gestures = h('input', { type: 'checkbox', checked: true });
    gestures.addEventListener('change', () => send({ type: 'settings', settings: { gestures: gestures.checked } }));
    const auto = h('select', {}, ...[[0, 'when I say'], [5, 'after 5s'], [10, 'after 10s'], [20, 'after 20s']].map(([value, text]) => h('option', { value: String(value), textContent: text })));
    auto.setAttribute('aria-label', 'Come back');
    auto.addEventListener('change', () => send({ type: 'settings', settings: { autoReturn: Number(auto.value) } }));
    const practice = h('button', { type: 'button', textContent: 'Practice' }); practice.addEventListener('click', onPractice);

    const panel = h('section', { className: 'panel', hidden: true },
      h('header', { className: 'head display' }, h('span', { textContent: 'Main Character Mode' }), practice),
      say, h('div', { className: 'grid' }, ...tiles), how,
      h('footer', { className: 'foot' }, h('label', { className: 'toggle' }, gestures, h('span'), 'Gestures'), h('label', {}, 'Come back ', auto)));
    panel.setAttribute('aria-label', 'Main Character Mode');

    const num = h('strong', { className: 'display' }), line = h('p', { className: 'display' });
    const cancel = h('button', { type: 'button', textContent: 'Cancel' }); cancel.addEventListener('click', () => send({ type: 'capture-cancel' }));
    const count = h('div', { className: 'count', hidden: true }, num, line, cancel); count.setAttribute('role', 'status');
    const root = h('div', { className: 'root' }, fab, panel, count);
    shadow.append(root);

    let place = pos || { right: 24, bottom: 104 };
    const layout = () => {
      const right = Math.min(Math.max(8, place.right), innerWidth - 66), bottom = Math.min(Math.max(8, place.bottom), innerHeight - 66);
      Object.assign(fab.style, { right: `${right}px`, bottom: `${bottom}px` });
      const pw = 348, ph = Math.min(panel.offsetHeight || 480, innerHeight - 24);
      const x = Math.min(Math.max(12, innerWidth - right - pw), innerWidth - pw - 12);
      const above = innerHeight - bottom - 58 - 10 - ph, y = above >= 12 ? above : Math.max(12, Math.min(innerHeight - ph - 12, innerHeight - bottom + 10));
      Object.assign(panel.style, { left: `${x}px`, top: `${y}px` });
    };
    const toggle = (open = panel.hidden) => { panel.hidden = !open; fab.setAttribute('aria-expanded', String(open)); layout(); };
    let drag = null;
    fab.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, ...place, moved: false }; fab.setPointerCapture(e.pointerId); });
    fab.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true; place = { right: drag.right - dx, bottom: drag.bottom - dy }; layout();
    });
    let dragged = false;
    fab.addEventListener('pointerup', () => { dragged = !!drag?.moved; if (dragged) onMove(place); drag = null; });
    fab.addEventListener('click', () => { if (dragged) { dragged = false; return; } toggle(); });
    shadow.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { toggle(false); fab.focus(); } });
    addEventListener('resize', layout);

    let key = '', noticeUntil = 0, lastNotice = 0;
    const update = (st) => {
      fab.dataset.phase = st.phase;
      const hint = st.hint, color = hint && MCM.powerById[hint.id].color;
      ring.setAttribute('stroke-dashoffset', String(LEN * (1 - (hint ? hint.progress : 0)))); ring.setAttribute('stroke', color || 'transparent');
      gestures.checked = st.settings.gestures; auto.value = String(st.settings.autoReturn);
      tiles.forEach((b, i) => { b.dataset.on = String(st.power === MCM.POWERS[i].id); b.disabled = !st.hasPlate || !!st.capture || st.phase === 'out' || st.phase === 'back'; });
      const c = st.capture;
      count.hidden = !c || c.stage === 'blocked';
      if (c) { num.textContent = c.stage === 'countdown' ? String(c.left) : ''; line.textContent = MCM.captureText(c); }
      if (st.notice && st.notice.id !== lastNotice) { lastNotice = st.notice.id; noticeUntil = Date.now() + 6000; if (st.notice.kind === 'need-plate') toggle(true); }

      const next = JSON.stringify([c?.stage, st.hasPlate, st.stale, st.phase, st.tracker, lastNotice, Date.now() < noticeUntil]);
      if (next === key) return;
      key = next;
      const big = (text, cmd) => { const b = h('button', { className: 'big', type: 'button', textContent: text }); b.addEventListener('click', () => send(cmd)); return b; };
      const link = (text, cmd) => { const b = h('button', { className: 'link', type: 'button', textContent: text }); b.addEventListener('click', () => send(cmd)); return b; };
      const p = (text) => h('p', { textContent: text });
      say.className = 'say';
      if (c?.stage === 'blocked') { say.classList.add('warn'); say.replaceChildren(p('Someone or something person-shaped is still in frame.'), big('Try again', { type: 'capture' }), h('div', { className: 'row' }, link('The room is empty, save it', { type: 'capture-force' }), link('Cancel', { type: 'capture-cancel' }))); toggle(true); }
      else if (!st.hasPlate) say.replaceChildren(p('First, save your room without you in it. That is what people see when you vanish.'), big('Save empty background', { type: 'capture' }));
      else if (st.phase === 'gone') say.replaceChildren(p('You are invisible. Use any power to come back.'), h('div', { className: 'row' }, link('Come back instantly (Alt+Shift+0)', { type: 'reset' })));
      else if (st.stale) { say.classList.add('warn'); say.replaceChildren(p('Your camera or room has moved, so the vanish may show a seam.'), big('Save background again', { type: 'capture' })); }
      else {
        const t = { loading: 'Loading hand tracking. Shortcuts already work.', failed: 'Hand tracking could not start. Clicks and shortcuts still work.' }[st.tracker];
        const msg = Date.now() < noticeUntil && st.notice ? st.notice.text : t || (st.settings.gestures ? 'Ready. Make a gesture, or click a power.' : 'Gestures are off. Click a power or use Alt+Shift+1 to 8.');
        say.replaceChildren(p(msg), h('div', { className: 'row' }, link('Save background again', { type: 'capture' })));
      }
      layout();
    };
    return { host, update, toggle, layout };
  };
})();

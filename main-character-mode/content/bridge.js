// Isolated content script: the only part that talks to the extension. It opens the tracker frame,
// shows the panel once a call uses the camera, saves settings and handles shortcuts.
(() => {
  const MCM = globalThis.__MCM;
  let panel = null, live = false, saved = null, lastSettings = '';
  const toEngine = (cmd) => document.dispatchEvent(new CustomEvent('mcm:cmd', { detail: JSON.stringify(cmd) }));
  const store = chrome.storage.local.get({ settings: null, pos: null }).catch(() => ({}));

  document.addEventListener('mcm:open-tracker', () => {
    const frame = document.createElement('iframe');
    frame.src = chrome.runtime.getURL('tracker/tracker.html');
    frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;width:1px;height:1px;right:0;bottom:0;border:0;opacity:0;pointer-events:none';
    frame.addEventListener('load', () => {
      const { port1, port2 } = new MessageChannel();
      frame.contentWindow.postMessage('mcm-tracker-port', new URL(frame.src).origin, [port1]);
      window.postMessage('mcm-port', location.origin, [port2]);
    }, { once: true });
    document.documentElement.append(frame);
  }, { once: true });

  document.addEventListener('mcm:state', async (e) => {
    const state = JSON.parse(e.detail);
    live = state.live;
    if (!panel) {
      if (!live) return;
      panel = 'pending';
      saved = await store;
      panel = MCM.createPanel({
        send: toEngine, pos: saved.pos,
        onMove: (pos) => chrome.storage.local.set({ pos }).catch(() => {}),
        onPractice: () => chrome.runtime.sendMessage({ type: 'mcm-open-practice' }).catch(() => {}),
      });
      const mount = () => { document.documentElement.append(panel.host); panel.layout(); };
      document.body ? mount() : addEventListener('DOMContentLoaded', mount, { once: true });
      lastSettings = JSON.stringify(saved.settings || state.settings);
      toEngine({ type: 'settings', settings: saved.settings || state.settings }); // echoes a fresh state back
      return;
    }
    if (panel === 'pending') return;
    panel.host.style.display = live || state.phase !== 'idle' ? '' : 'none';
    const s = JSON.stringify(state.settings);
    if (s !== lastSettings) { lastSettings = s; chrome.storage.local.set({ settings: state.settings }).catch(() => {}); }
    panel.update(state);
  });

  const run = (cmd) => { if (!live) return; if (cmd.type === 'toggle-panel') panel?.toggle?.(); else toEngine(cmd); };
  addEventListener('keydown', (e) => {
    const cmd = MCM.commandForKey(e);
    if (!cmd) return;
    if (live) { e.preventDefault(); e.stopImmediatePropagation(); run(cmd); }
    else chrome.runtime.sendMessage({ type: 'mcm-relay', cmd }).catch(() => {}); // another frame may own the camera
  }, true);
  chrome.runtime.onMessage.addListener((m) => { if (m?.type === 'mcm-cmd') run(m.cmd); });
})();

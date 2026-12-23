// Runs inside the page, before the call's own code. When the call asks for the camera it receives the
// processed track instead. Everything else about that track still reports the real camera, so device
// pickers, resolution changes and "turn camera off" keep working.
(() => {
  const MCM = globalThis.__MCM;
  const nativeGUM = globalThis.MediaDevices?.prototype?.getUserMedia;
  if (!nativeGUM || !globalThis.MediaStreamTrackProcessor || !globalThis.MediaStreamTrackGenerator) return;

  const send = (name, data) => document.dispatchEvent(new CustomEvent(name, { detail: JSON.stringify(data) }));
  const engine = new MCM.Engine({
    openTracker: () => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('tracker frame did not load')), 30000);
      addEventListener('message', function onPort(e) {
        if (e.source !== window || e.data !== 'mcm-port' || !e.ports[0]) return;
        e.stopImmediatePropagation(); removeEventListener('message', onPort, true); clearTimeout(timer); resolve(e.ports[0]);
      }, true);
      send('mcm:open-tracker', {});
    }),
  });
  document.addEventListener('mcm:cmd', (e) => { try { engine.command(JSON.parse(e.detail)); } catch (err) { console.warn('[Main Character Mode]', err); } });

  // Output track -> { real, pipe, live: Set of output tracks (clones included) still in use }
  const families = new WeakMap();
  const T = MediaStreamTrack.prototype;
  const own = { stop: T.stop, clone: T.clone, getSettings: T.getSettings, getCapabilities: T.getCapabilities, getConstraints: T.getConstraints, applyConstraints: T.applyConstraints };
  const adopt = (track, fam) => { families.set(track, fam); fam.live.add(track); };

  T.stop = function stop() {
    const fam = families.get(this);
    own.stop.call(this);
    // The camera light goes out once the call has let go of every copy.
    if (fam && fam.live.delete(this) && !fam.live.size) fam.pipe.end();
  };
  T.clone = function clone() {
    const fam = families.get(this), copy = own.clone.call(this);
    if (fam && copy.readyState === 'live') adopt(copy, fam);
    return copy;
  };
  for (const name of ['getSettings', 'getCapabilities', 'getConstraints', 'applyConstraints']) {
    if (!own[name]) continue;
    T[name] = { [name](...args) { return own[name].apply(families.get(this)?.real || this, args); } }[name];
  }
  const label = Object.getOwnPropertyDescriptor(T, 'label');
  Object.defineProperty(T, 'label', { ...label, get() { return label.get.call(families.get(this)?.real || this); } });
  const streamClone = MediaStream.prototype.clone;
  MediaStream.prototype.clone = function clone() {
    const copy = streamClone.call(this), from = this.getVideoTracks(), to = copy.getVideoTracks();
    from.forEach((t, i) => { const fam = families.get(t); if (fam && to[i]) adopt(to[i], fam); });
    return copy;
  };

  let announced = false;
  async function wrap(stream) {
    const real = stream.getVideoTracks()[0];
    if (!real) return stream;
    if (!announced) { announced = true; engine.on((s) => send('mcm:state', s)); }
    const pipe = await engine.add(real);
    adopt(pipe.output, { real, pipe, live: new Set() });
    real.addEventListener('ended', () => { pipe.end(); pipe.output.dispatchEvent(new Event('ended')); });
    return new MediaStream([...stream.getAudioTracks(), pipe.output]);
  }
  const isScreen = (v) => !!(v && typeof v === 'object' && (v.mandatory?.chromeMediaSource || v.chromeMediaSource));

  MediaDevices.prototype.getUserMedia = async function getUserMedia(constraints) {
    const stream = await nativeGUM.apply(this, arguments);
    if (!constraints?.video || isScreen(constraints.video)) return stream;
    try { return await wrap(stream); }
    catch (e) { console.warn('[Main Character Mode] using the normal camera:', e); return stream; }
  };
  // The old callback form, still used by some web clients.
  const legacy = function (constraints, ok, bad) { navigator.mediaDevices.getUserMedia(constraints).then(ok, bad); };
  for (const name of ['webkitGetUserMedia', 'getUserMedia']) if (name in Navigator.prototype) Navigator.prototype[name] = legacy;
})();

// The eight powers: single source of truth for names, shortcuts, colours, timing and copy.
(() => {
  const MCM = (globalThis.__MCM ||= {});

  // out / back: seconds for the vanish and for the return (the same effect run backwards).
  MCM.POWERS = [
    { id: 'optic',    name: 'Optic Blast',  color: '#ff2d2d', out: 2.7, back: 1.7, hold: 0.45,
      gesture: 'Hold a V sign beside your eyes', vanish: 'Beams fire from your eyes and burn you out of frame' },
    { id: 'mask',     name: 'Iron Monarch', color: '#1fd655', out: 3.8, back: 2.2, hold: 0.5,
      gesture: 'Bring two fists together under your chin', vanish: 'A steel mask forges on, then green fire takes you' },
    { id: 'portal',   name: 'Portal',       color: '#ff8a1f', out: 3.2, back: 2.2, hold: 0,
      gesture: 'Draw a full circle with one finger', vanish: 'A ring of sparks opens, swallows you and snaps shut' },
    { id: 'telepath', name: 'Mind Fade',    color: '#a45cff', out: 2.8, back: 1.8, hold: 0.6,
      gesture: 'Touch one finger to your temple', vanish: 'Psychic ripples pull you apart until nobody sees you' },
    { id: 'claws',    name: 'Claw Slash',   color: '#ffb000', out: 2.4, back: 1.6, hold: 0.45,
      gesture: 'Hold up three fingers, pinky down', vanish: 'Three slashes cut you to ribbons that slide away' },
    { id: 'bifrost',  name: 'Bifrost',      color: '#27b7ff', out: 2.9, back: 2.0, hold: 0.5,
      gesture: 'Raise one fist above your forehead', vanish: 'A rainbow beam drops and pulls you into the sky' },
    { id: 'snap',     name: 'The Snap',     color: '#b08d6a', out: 4.0, back: 2.4, hold: 0,
      gesture: 'Snap: thumb and middle finger, then flick', vanish: 'You crumble to ash and blow away' },
    { id: 'rings',    name: 'Gold Rings',   color: '#ffc93c', out: 3.6, back: 2.2, hold: 0.55,
      gesture: 'Show both open palms', vanish: 'Ten glowing rings orbit, tighten and squeeze you to light' },
  ];
  MCM.POWERS.forEach((p, i) => { p.index = i; p.key = String(i + 1); });
  MCM.powerById = Object.fromEntries(MCM.POWERS.map((p) => [p.id, p]));

  // One parser for every place that listens for Alt+Shift shortcuts. Uses event.code,
  // because Option+Shift+1 types a symbol on a Mac instead of "1".
  MCM.commandForKey = (e) => {
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.repeat) return null;
    const digit = /^(?:Digit|Numpad)([0-8])$/.exec(e.code);
    if (digit) return digit[1] === '0' ? { type: 'reset' } : { type: 'power', id: MCM.POWERS[digit[1] - 1].id };
    if (e.code === 'KeyB') return { type: 'capture' };
    if (e.code === 'KeyG') return { type: 'toggle-gestures' };
    if (e.code === 'KeyP') return { type: 'toggle-panel' };
    return null;
  };
})();

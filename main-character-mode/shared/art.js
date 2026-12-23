// Cartoon-glove drawings of every gesture, built from a tiny 21-point hand model
// (same point order as MediaPipe). Built with DOM calls, never HTML strings, so it is safe inside Meet.
(() => {
  const MCM = (globalThis.__MCM ||= {});
  const BASE = { index: [-0.28, -0.95, -9, 0.88], middle: [-0.05, -1, -2, 0.98], ring: [0.17, -0.95, 5, 0.9], pinky: [0.37, -0.82, 14, 0.7] };

  // up: fingers that are raised. Units: wrist to middle knuckle = 1, wrist at 0,0, fingers up.
  MCM.handPose = ({ up = [], thumb = 'in', spread = 1, snap = null }) => {
    const pts = [[0, 0], [-0.26, -0.2], [-0.5, -0.46]];
    if (snap === 'ready') pts.push([-0.55, -0.9], [-0.42, -1.26]);
    else if (thumb === 'out' || snap === 'done') pts.push([-0.76, -0.72], [-0.96, -0.95]);
    else pts.push([-0.42, -0.66], [-0.1, -0.68]);
    for (const [name, [x, y, deg, len]] of Object.entries(BASE)) {
      const a = (deg * spread * Math.PI) / 180, d = [Math.sin(a), -Math.cos(a)], at = (k) => [x + d[0] * k * len, y + d[1] * k * len];
      if (name === 'middle' && snap === 'ready') pts.push([x, y], [-0.08, -1.42], [-0.24, -1.5], [-0.38, -1.36]);
      else if (up.includes(name)) pts.push([x, y], at(0.46), at(0.75), at(1));
      else pts.push([x, y], at(0.26), at(0.06), at(-0.3));
    }
    return pts;
  };

  const HANDS = {
    v: { up: ['index', 'middle'], spread: 1.7 }, fist: {}, point: { up: ['index'] },
    three: { up: ['index', 'middle', 'ring'], spread: 1.5 }, palm: { up: ['index', 'middle', 'ring', 'pinky'], thumb: 'out', spread: 1.4 }, snap: { up: ['index'], snap: 'ready' },
  };
  // Scenes on a 120 x 90 stage: [hand, x, y, size, rotation, flipped]
  const SCENES = {
    optic: { hands: [['v', 88, 52, 15, -48, 1]], marks: [['M63 34H118', 5], ['M63 34H118', 1.6, '#fff']] },
    mask: { hands: [['fist', 49, 82, 17, 14, 0], ['fist', 71, 82, 17, -14, 1]], marks: [['M60 58v-5M52 59l-3-4M68 59l3-4', 2.4]] },
    portal: { hands: [['point', 91, 80, 17, 0, 1]], marks: [['M105 34a17 17 0 1 1-6-10', 3.4], ['M92 21l8 3 1-9', 3.4]] },
    telepath: { hands: [['point', 93, 60, 15, -58, 1]], marks: [['M83 24q6 6 4 13M90 19q9 9 6 20', 2.6]] },
    claws: { hands: [['three', 92, 78, 19, 6, 1]], marks: [['M10 20l18 46M22 16l18 46M-2 26l18 44', 3.6]] },
    bifrost: { hands: [['fist', 92, 30, 17, 0, 1]], arm: [92, 30, 86, 88], marks: [['M106 30V12M101 17l5-6 5 6', 3.2]] },
    snap: { hands: [['snap', 90, 80, 20, -4, 1]], marks: [['M103 40l6-7M108 49l9-2M96 36l1-9', 3]] },
    rings: { hands: [['palm', 24, 80, 18, -6, 0], ['palm', 96, 80, 18, 6, 1]], marks: [] },
  };

  const NS = 'http://www.w3.org/2000/svg';
  const el = (name, attrs, ...kids) => { const n = document.createElementNS(NS, name); for (const k in attrs) n.setAttribute(k, attrs[k]); n.append(...kids); return n; };
  const INK = '#16120e', PAPER = '#fffaf0';

  function glove(kind, x, y, size, rot, flip) {
    const p = MCM.handPose(HANDS[kind]), g = el('g', { transform: `translate(${x} ${y}) rotate(${rot}) scale(${flip ? -size : size} ${size})`, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' });
    const line = (pts, w, c, extra = {}) => el('path', { d: 'M' + pts.map((q) => q.join(' ')).join('L'), stroke: c, 'stroke-width': w, ...extra });
    const palm = [p[0], [-0.22, -0.12], p[5], p[9], p[13], p[17], [0.24, -0.1]];
    const both = (pts, w) => g.append(line(pts, w, INK), line(pts, w - 0.13, PAPER));
    g.append(line([[0, 0.02], [0, 0.42]], 0.72, INK), line([[0, 0.02], [0, 0.42]], 0.58, PAPER));
    const fingers = [5, 9, 13, 17].map((s) => p.slice(s, s + 4)), isUp = (f) => f[3][1] < f[0][1] - 0.3;
    fingers.filter(isUp).forEach((f) => both(f, 0.37));
    g.append(line([...palm, p[0]], 0.42, INK, { fill: INK }), line([...palm, p[0]], 0.29, PAPER, { fill: PAPER }));
    fingers.filter((f) => !isUp(f)).forEach((f) => both([f[1], f[3]], 0.38));
    both(p.slice(1, 5), 0.37);
    return g;
  }

  // A small illustration of the gesture for one power.
  MCM.gestureArt = (id) => {
    const s = SCENES[id], color = MCM.powerById[id].color;
    const svg = el('svg', { viewBox: '0 0 120 90', role: 'img', 'aria-label': MCM.powerById[id].gesture });
    svg.append(el('rect', { width: 120, height: 90, fill: color }));
    const dots = el('g', { fill: INK, opacity: 0.13 });
    for (let r = 0; r < 9; r++) for (let c = 0; c < 16; c++) dots.append(el('circle', { cx: c * 8 + (r % 2) * 4, cy: 90 - r * 6, r: Math.max(0.3, 2.6 - r * 0.28) }));
    svg.append(dots);
    if (s.arm) svg.append(el('path', { d: `M${s.arm[0]} ${s.arm[1]}L${s.arm[2]} ${s.arm[3]}`, stroke: INK, 'stroke-width': 13, 'stroke-linecap': 'round' }));
    svg.append(el('path', { d: 'M24 92c2-20 16-25 28-27V56h16v9c12 2 26 7 28 27z', fill: INK }), el('ellipse', { cx: 60, cy: 38, rx: 17, ry: 21, fill: INK }),
      el('path', { d: 'M52 35h5M63 35h5', stroke: PAPER, 'stroke-width': 2.6, 'stroke-linecap': 'round' }));
    for (const [d, w, c] of s.marks) svg.append(el('path', { d, stroke: c || PAPER, 'stroke-width': w, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    for (const h of s.hands) svg.append(glove(...h));
    return svg;
  };
  MCM.starPath = 'M50 4l11 25 26-10-10 26 19 13-23 9 5 26-25-12-17 20-7-26-26 3 14-22L1 38l26-3-3-26 20 17z';
  MCM.svg = el;
})();

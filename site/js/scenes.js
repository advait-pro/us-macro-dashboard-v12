// Original illustrations for sub-tab covers: flat, layered landscapes drawn in code (no photos, no outside images).
// Each scene returns SVG markup for a 1200 x 400 frame. A seeded random generator keeps every scene the same on each visit.
const W = 1200, H = 400;
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const f = (n) => Math.round(n * 10) / 10;

const PAL = {
  dawn: { sky: ['#f6d9c4', '#f9ece0', '#e9eaf7'], sun: '#f3a26b', far: '#c9c3e0', mid: '#9d98c6', near: '#6f6aa3', ground: '#4b4778', water: '#b9c4ea', ink: '#2e2b4f', glow: '#ffd7a8' },
  day: { sky: ['#cfe3f3', '#e7f0f6', '#f6f1e7'], sun: '#f7c66a', far: '#b9cfc6', mid: '#86ad9c', near: '#5b8a74', ground: '#3f6b57', water: '#a9cbe0', ink: '#24403a', glow: '#fff2c4' },
  dusk: { sky: ['#f2b58f', '#e89a8f', '#8f86b8'], sun: '#ffd08a', far: '#9c83a8', mid: '#6f5d8c', near: '#4a3f6b', ground: '#2f2948', water: '#c39aa8', ink: '#1f1a33', glow: '#ffcf8a' },
  night: { sky: ['#1d2342', '#2b3260', '#4a4f86'], sun: '#f4efd6', far: '#3a4170', mid: '#2c315a', near: '#1f2446', ground: '#151933', water: '#2e3a6b', ink: '#0d1026', glow: '#ffd98a' },
  storm: { sky: ['#9aa3b5', '#b9bfcc', '#d7d9e0'], sun: '#e8e6dc', far: '#8f97a8', mid: '#6c7487', near: '#4d5466', ground: '#363b4a', water: '#8f9bb0', ink: '#22262f', glow: '#f2e6c4' },
  desert: { sky: ['#f7c98f', '#f8dcb4', '#f4ead8'], sun: '#f08a4b', far: '#e2b48a', mid: '#cf9468', near: '#a86f4a', ground: '#7d4f34', water: '#e8c8a8', ink: '#3b2416', glow: '#ffe0b0' },
};

// ---- building blocks
const sky = (p, id) => `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky[2]}"/><stop offset=".55" stop-color="${p.sky[1]}"/><stop offset="1" stop-color="${p.sky[0]}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#${id})"/>`;
const sun = (p, x, y, r) => `<circle cx="${x}" cy="${y}" r="${r * 2.2}" fill="${p.glow}" opacity=".35"/><circle cx="${x}" cy="${y}" r="${r}" fill="${p.sun}"/>`;
const stars = (r, n = 60) => Array.from({ length: n }, () => `<circle cx="${f(r() * W)}" cy="${f(r() * H * 0.55)}" r="${f(0.5 + r() * 1.2)}" fill="#fff" opacity="${f(0.3 + r() * 0.6)}"/>`).join('');
const ridge = (r, base, amp, rough, color, op = 1, step = 40) => {
  let d = `M0,${H}L0,${base}`; let y = base;
  for (let x = 0; x <= W + step; x += step) { y = base - amp * (0.5 + 0.5 * Math.sin(x / (180 + rough * 40) + r() * 0.6)) - r() * rough * 10; d += `L${x},${f(y)}`; }
  return `<path d="${d}L${W},${H}Z" fill="${color}" opacity="${op}"/>`;
};
const hills = (r, base, amp, color, n = 4) => {
  let d = `M0,${H}L0,${base}`;
  const seg = W / n;
  for (let i = 0; i < n; i++) { const x0 = i * seg, h = amp * (0.5 + r() * 0.8); d += `Q${f(x0 + seg / 2)},${f(base - h * 2)} ${f(x0 + seg)},${f(base - r() * amp * 0.3)}`; }
  return `<path d="${d}L${W},${H}Z" fill="${color}"/>`;
};
const cloud = (x, y, s, c, op = 0.8) => `<g opacity="${op}" fill="${c}"><ellipse cx="${x}" cy="${y}" rx="${46 * s}" ry="${14 * s}"/><ellipse cx="${x - 18 * s}" cy="${y - 9 * s}" rx="${22 * s}" ry="${15 * s}"/><ellipse cx="${x + 14 * s}" cy="${y - 13 * s}" rx="${26 * s}" ry="${18 * s}"/></g>`;
const water = (p, y) => `<rect x="0" y="${y}" width="${W}" height="${H - y}" fill="${p.water}"/>` + Array.from({ length: 9 }, (_, i) => `<line x1="${100 + i * 120}" x2="${150 + i * 120}" y1="${y + 18 + (i % 3) * 16}" y2="${y + 18 + (i % 3) * 16}" stroke="#fff" stroke-width="2" opacity=".35" stroke-linecap="round"/>`).join('');
const tree = (x, y, s, c) => `<path d="M${x},${y}l${-10 * s},0l${10 * s},${-34 * s}l${10 * s},${34 * s}z" fill="${c}"/><rect x="${x - 1.5 * s}" y="${y}" width="${3 * s}" height="${6 * s}" fill="${c}"/>`;
const roundTree = (x, y, s, c) => `<circle cx="${x}" cy="${y - 16 * s}" r="${13 * s}" fill="${c}"/><rect x="${x - 2 * s}" y="${y - 6 * s}" width="${4 * s}" height="${10 * s}" fill="${c}"/>`;
const towers = (r, x0, x1, base, hMin, hMax, c, lit, wMin = 26, wMax = 60) => {
  let s = '', x = x0;
  while (x < x1) {
    const w = wMin + r() * (wMax - wMin), h = hMin + r() * (hMax - hMin);
    s += `<rect x="${f(x)}" y="${f(base - h)}" width="${f(w)}" height="${f(h)}" fill="${c}"/>`;
    if (r() < 0.35) s += `<rect x="${f(x + w / 2 - 1)}" y="${f(base - h - 18)}" width="2" height="18" fill="${c}"/>`;
    if (lit) for (let yy = base - h + 10; yy < base - 8; yy += 12) for (let xx = x + 5; xx < x + w - 6; xx += 9) if (r() < 0.32) s += `<rect x="${f(xx)}" y="${f(yy)}" width="4" height="5" fill="${lit}" opacity="${f(0.5 + r() * 0.5)}"/>`;
    x += w + 2 + r() * 6;
  }
  return s;
};
const house = (x, y, s, wall, roof, win) => `<rect x="${x}" y="${y - 26 * s}" width="${36 * s}" height="${26 * s}" fill="${wall}"/><path d="M${x - 4 * s},${y - 26 * s}L${x + 18 * s},${y - 44 * s}L${x + 40 * s},${y - 26 * s}Z" fill="${roof}"/><rect x="${x + 6 * s}" y="${y - 19 * s}" width="${8 * s}" height="${8 * s}" fill="${win}"/><rect x="${x + 22 * s}" y="${y - 14 * s}" width="${8 * s}" height="${14 * s}" fill="${roof}"/>`;
const pumpjack = (x, y, s, c, beam = 0) => `<g fill="${c}" stroke="${c}"><path d="M${x},${y}l${14 * s},${-38 * s}l${14 * s},${38 * s}" fill="none" stroke-width="${3 * s}"/><g transform="rotate(${beam} ${x + 14 * s} ${y - 40 * s})"><rect x="${x - 22 * s}" y="${y - 43 * s}" width="${64 * s}" height="${6 * s}" rx="${2 * s}"/><path d="M${x + 40 * s},${y - 46 * s}q${10 * s},${6 * s} 0,${14 * s}z"/></g><line x1="${x + 46 * s}" y1="${y - 34 * s}" x2="${x + 46 * s}" y2="${y}" stroke-width="${1.5 * s}"/><rect x="${x - 26 * s}" y="${y - 16 * s}" width="${12 * s}" height="${16 * s}"/><rect x="${x - 30 * s}" y="${y}" width="${82 * s}" height="${3 * s}"/></g>`;
const tank = (x, y, w, h, c, top) => `<rect x="${x}" y="${y - h}" width="${w}" height="${h}" fill="${c}"/><ellipse cx="${x + w / 2}" cy="${y - h}" rx="${w / 2}" ry="${w / 9}" fill="${top}"/>`;
const column = (x, y, w, h, c) => `<rect x="${x}" y="${y - h}" width="${w}" height="${h}" rx="${w / 3}" fill="${c}"/>` + Array.from({ length: Math.floor(h / 22) }, (_, i) => `<rect x="${x - 3}" y="${y - h + 14 + i * 22}" width="${w + 6}" height="2" fill="${c}"/>`).join('');
const flare = (x, y, h, c, flame) => `<rect x="${x}" y="${y - h}" width="4" height="${h}" fill="${c}"/><path d="M${x + 2},${y - h - 2}q-9,-14 0,-30q9,16 0,30z" fill="${flame}"/><circle cx="${x + 2}" cy="${y - h - 14}" r="26" fill="${flame}" opacity=".18"/>`;
const ship = (x, y, s, hull, deck, dome) => `<path d="M${x},${y}l${12 * s},${18 * s}h${236 * s}l${12 * s},${-18 * s}z" fill="${hull}"/><rect x="${x + 214 * s}" y="${y - 30 * s}" width="${30 * s}" height="${30 * s}" fill="${deck}"/><rect x="${x + 220 * s}" y="${y - 40 * s}" width="${10 * s}" height="${10 * s}" fill="${deck}"/>` + [0, 1, 2, 3].map((i) => `<path d="M${x + 22 * s + i * 48 * s},${y}a${22 * s},${22 * s} 0 0 1 ${44 * s},0z" fill="${dome}"/>`).join('');
const crane = (x, y, h, c) => `<g stroke="${c}" stroke-width="3" fill="none"><line x1="${x}" y1="${y}" x2="${x}" y2="${y - h}"/><line x1="${x - 40}" y1="${y - h}" x2="${x + 150}" y2="${y - h}"/><line x1="${x}" y1="${y - h - 22}" x2="${x + 150}" y2="${y - h}"/><line x1="${x}" y1="${y - h - 22}" x2="${x - 40}" y2="${y - h}"/><line x1="${x + 120}" y1="${y - h}" x2="${x + 120}" y2="${y - h + 60}" stroke-width="1.5"/></g><rect x="${x + 112}" y="${y - h + 60}" width="16" height="10" fill="${c}"/>`;
const rain = (r, c, n = 90) => Array.from({ length: n }, () => { const x = r() * W, y = r() * H * 0.8; return `<line x1="${f(x)}" y1="${f(y)}" x2="${f(x - 6)}" y2="${f(y + 18)}" stroke="${c}" stroke-width="1.2" opacity=".45"/>`; }).join('');


const coins = (x, y, n, c, edge, w = 44) => Array.from({ length: n }, (_, i) => `<ellipse cx="${x}" cy="${y - i * 7}" rx="${w / 2}" ry="7" fill="${c}" stroke="${edge}" stroke-width="1.2"/>`).join('');
const bank = (x, y, w, h, c, shade) => { // a classical bank front: steps, columns, pediment
  const cols = 6, cw = w / (cols * 2 - 1);
  let s = `<rect x="${x - 12}" y="${y}" width="${w + 24}" height="8" fill="${shade}"/><rect x="${x - 6}" y="${y - 8}" width="${w + 12}" height="8" fill="${c}"/>`;
  for (let i = 0; i < cols; i++) s += `<rect x="${x + i * 2 * cw}" y="${y - 8 - h}" width="${cw}" height="${h}" fill="${c}"/>`;
  return s + `<rect x="${x - 10}" y="${y - h - 22}" width="${w + 20}" height="14" fill="${c}"/><path d="M${x - 14},${y - h - 22} L${x + w / 2},${y - h - 62} L${x + w + 14},${y - h - 22}Z" fill="${shade}"/><circle cx="${x + w / 2}" cy="${y - h - 38}" r="7" fill="${c}"/>`;
};


const person = (x, y, s, c) => `<circle cx="${x}" cy="${y - 34 * s}" r="${6 * s}" fill="${c}"/><path d="M${x - 8 * s},${y} v${-16 * s} q0,${-10 * s} ${8 * s},${-10 * s} q${8 * s},0 ${8 * s},${10 * s} v${16 * s}z" fill="${c}"/>`;
const car = (x, y, s, c, win = '#dfe8f2') => `<path d="M${x},${y} v${-10 * s} q0,-4 4,-5 l${12 * s},-2 l${10 * s},${-10 * s} h${26 * s} l${12 * s},${10 * s} l${12 * s},2 q4,1 4,5 v${10 * s}z" fill="${c}"/><path d="M${x + 20 * s},${y - 17 * s} l${7 * s},${-7 * s} h${10 * s} v${7 * s}z M${x + 40 * s},${y - 17 * s} v${-7 * s} h${6 * s} l${7 * s},${7 * s}z" fill="${win}"/><circle cx="${x + 15 * s}" cy="${y}" r="${6 * s}" fill="#222"/><circle cx="${x + 58 * s}" cy="${y}" r="${6 * s}" fill="#222"/>`;
const truck = (x, y, s, c, box) => `<rect x="${x}" y="${y - 34 * s}" width="${70 * s}" height="${30 * s}" fill="${box}"/><path d="M${x + 72 * s},${y - 4 * s} v${-22 * s} h${14 * s} l${8 * s},${10 * s} v${12 * s}z" fill="${c}"/><circle cx="${x + 14 * s}" cy="${y}" r="${5 * s}" fill="#222"/><circle cx="${x + 56 * s}" cy="${y}" r="${5 * s}" fill="#222"/><circle cx="${x + 82 * s}" cy="${y}" r="${5 * s}" fill="#222"/>`;
const box = (x, y, w, h, c) => `<rect x="${x}" y="${y - h}" width="${w}" height="${h}" fill="${c}"/>` + Array.from({ length: Math.floor(w / 8) }, (_, i) => `<rect x="${x + 4 + i * 8}" y="${y - h + 3}" width="2" height="${h - 6}" fill="#000" opacity=".12"/>`).join('');
const gantry = (x, y, h, c) => `<g fill="${c}"><rect x="${x}" y="${y - h}" width="6" height="${h}"/><rect x="${x + 60}" y="${y - h}" width="6" height="${h}"/><rect x="${x - 70}" y="${y - h - 6}" width="200" height="10"/><rect x="${x + 20}" y="${y - h + 4}" width="20" height="40" opacity=".8"/></g>`;
const dome = (x, y, w, c, shade) => `<rect x="${x - w / 2}" y="${y - 60}" width="${w}" height="60" fill="${c}"/>` + Array.from({ length: 9 }, (_, i) => `<rect x="${x - w / 2 + 10 + i * (w - 20) / 8}" y="${y - 54}" width="5" height="48" fill="${shade}" opacity=".5"/>`).join('') + `<rect x="${x - w / 5}" y="${y - 100}" width="${w / 2.5}" height="40" fill="${c}"/><path d="M${x - w / 5},${y - 100} a${w / 5},${w / 5.5} 0 0 1 ${w / 2.5},0z" fill="${c}"/><rect x="${x - 3}" y="${y - 100 - w / 5.5 - 22}" width="6" height="22" fill="${c}"/><rect x="${x - w / 2 - 8}" y="${y}" width="${w + 16}" height="8" fill="${shade}"/>`;
const turbine = (x, y, h, c, a = 0) => `<path d="M${x - 3},${y} L${x - 1.5},${y - h} h3 L${x + 3},${y}z" fill="${c}"/><g transform="rotate(${a} ${x} ${y - h})" fill="${c}"><path d="M${x},${y - h} l-3,-2 l3,${-h * 0.45} l3,${h * 0.45}z"/><path d="M${x},${y - h} l-3,-2 l3,${-h * 0.45} l3,${h * 0.45}z" transform="rotate(120 ${x} ${y - h})"/><path d="M${x},${y - h} l-3,-2 l3,${-h * 0.45} l3,${h * 0.45}z" transform="rotate(240 ${x} ${y - h})"/></g><circle cx="${x}" cy="${y - h}" r="3" fill="${c}"/>`;
const pylon = (x, y, h, c) => `<g stroke="${c}" stroke-width="2" fill="none"><path d="M${x - 18},${y} L${x - 4},${y - h} h8 L${x + 18},${y} M${x - 26},${y - h * 0.78} h52 M${x - 20},${y - h * 0.58} h40 M${x - 12},${y} L${x + 8},${y - h * 0.4} M${x + 12},${y} L${x - 8},${y - h * 0.4}"/></g>`;

// ---- scenes
export const SCENES = {
  // ---- economy
  economy(r, p = PAL.day) { // growth: factory, offices and a busy highway
    let s = sky(p, 'h1') + sun(p, 1100, 80, 30) + cloud(900, 90, 1.1, '#fff', 0.7) + towers(r, 760, 1200, 300, 60, 170, p.far, null, 30, 60);
    s += `<rect x="430" y="230" width="200" height="70" fill="${p.mid}"/>` + [0, 1, 2, 3].map((i) => `<path d="M${430 + i * 50},230 l25,-26 v26z" fill="${p.mid}"/>`).join('') + `<rect x="600" y="170" width="16" height="60" fill="${p.mid}"/>` + cloud(612, 150, 0.7, '#fff', 0.7);
    s += `<rect y="300" width="${W}" height="100" fill="${p.near}"/><rect y="335" width="${W}" height="30" fill="#6a6f7a"/>` + Array.from({ length: 14 }, (_, i) => `<rect x="${i * 90}" y="349" width="40" height="3" fill="#fff" opacity=".7"/>`).join('');
    return s + truck(470, 360, 1, '#c0504d', '#e8e2d4') + car(680, 360, 0.9, '#4f6fb3') + truck(860, 360, 1, '#3d6b5a', '#f0d9a8') + car(1060, 360, 0.9, '#d98a3a');
  },
  work(r, p = PAL.dawn) { // labour: people heading to work past offices and a works gate
    let s = sky(p, 'h2') + sun(p, 1080, 120, 34) + towers(r, 520, 1200, 320, 80, 190, p.far, p.glow, 34, 70) + `<rect y="320" width="${W}" height="80" fill="${p.mid}"/>`;
    const cs = ['#2e2b4f', '#5a4e7a', '#3d6b5a', '#b4655a', '#6c7a99'];
    for (let i = 0; i < 12; i++) s += person(460 + i * 62 + (i % 3) * 8, 372 - (i % 2) * 4, 1.15 + (i % 3) * 0.12, cs[i % 5]);
    return s;
  },
  groceries(r, p = PAL.day) { // inflation: shop shelves with price tags and a trolley
    let s = sky(p, 'h3') + `<rect x="380" y="60" width="820" height="290" fill="#f4efe6"/>`;
    const goods = ['#d9534f', '#f0ad4e', '#5cb85c', '#5b8fd8', '#a46fd0', '#e5d36b'];
    for (let row = 0; row < 3; row++) { const y = 140 + row * 80; s += `<rect x="400" y="${y}" width="780" height="8" fill="#b9a98c"/>`; for (let i = 0; i < 18; i++) { const hh = 28 + (i * 7 + row * 5) % 22; s += `<rect x="${410 + i * 42}" y="${y - hh}" width="30" height="${hh}" rx="3" fill="${goods[(i + row) % 6]}"/>`; if (i % 4 === 1) s += `<rect x="${412 + i * 42}" y="${y + 10}" width="30" height="14" fill="#fff" stroke="#c0504d"/><text x="${427 + i * 42}" y="${y + 21}" font-size="9" text-anchor="middle" font-family="system-ui,sans-serif" fill="#c0504d">$</text>`; } }
    s += `<rect y="350" width="${W}" height="50" fill="#d8cfc0"/>`;
    return s + `<g stroke="${p.ink}" stroke-width="4" fill="none"><path d="M760,300 h26 l22,70 h120 l20,-56 h-150"/><path d="M800,340 h130"/></g><circle cx="820" cy="385" r="8" fill="${p.ink}"/><circle cx="910" cy="385" r="8" fill="${p.ink}"/><rect x="830" y="300" width="22" height="30" fill="#f0ad4e"/><rect x="858" y="292" width="20" height="38" fill="#5cb85c"/><rect x="884" y="306" width="24" height="24" fill="#d9534f"/>`;
  },
  fed(r, p = PAL.dawn) { // Fed projections: a marble central bank with a flag and a dot plot in the sky
    let s = sky(p, 'h4') + sun(p, 1110, 100, 30) + hills(r, 340, 20, p.far, 3) + bank(600, 350, 360, 150, '#efe8dc', p.near);
    s += `<rect x="1040" y="140" width="4" height="210" fill="${p.ink}"/><path d="M1044,142 h60 v36 h-60z" fill="#b4655a"/><path d="M1044,142 h26 v18 h-26z" fill="#3f4f8a"/>`;
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4 + (i % 3); j++) s += `<circle cx="${640 + i * 70}" cy="${70 + j * 11 + i * 6}" r="4" fill="${p.ink}" opacity=".55"/>`;
    return s;
  },
  framing(r, p = PAL.day) { // housing: a timber-framed house going up next to finished ones
    let s = sky(p, 'h5') + sun(p, 1110, 90, 30) + hills(r, 320, 26, p.far, 3) + `<rect y="340" width="${W}" height="60" fill="${p.mid}"/>`;
    s += house(440, 342, 1.7, '#f0e2cf', '#b4655a', p.glow) + house(1060, 342, 1.7, '#dde3ea', '#6c7a99', p.glow);
    const wood = '#c99a52';
    s += `<g stroke="${wood}" stroke-width="5" fill="none"><path d="M650,340 v-110 h240 v110 M650,230 L770,150 L890,230 M690,340 v-110 M730,340 v-110 M770,340 v-110 M810,340 v-110 M850,340 v-110 M650,285 h240 M710,190 v40 M830,190 v40"/></g>`;
    return s + `<g stroke="${p.ink}" stroke-width="2" fill="none"><path d="M920,340 l40,-120 M935,340 l40,-120 M925,320 h12 M933,290 h12 M941,260 h12 M949,230 h12"/></g>`;
  },
  cars(r, p = PAL.dusk) { // autos: a dealer forecourt at dusk with cars in a row
    let s = sky(p, 'h6') + sun(p, 1100, 220, 44) + ridge(r, 280, 20, 1, p.far) + `<rect x="470" y="200" width="420" height="110" fill="${p.near}"/><rect x="490" y="220" width="380" height="70" fill="${p.glow}" opacity=".55"/><rect x="470" y="190" width="420" height="14" fill="${p.ink}"/>`;
    s += `<rect y="310" width="${W}" height="90" fill="${p.ground}"/>` + Array.from({ length: 8 }, (_, i) => `<rect x="${400 + i * 100}" y="384" width="60" height="3" fill="#fff" opacity=".4"/>`).join('');
    const cs = ['#d9534f', '#5b8fd8', '#f0f0f0', '#e5b84a', '#3d6b5a', '#8a8a8a'];
    for (let i = 0; i < 6; i++) s += car(420 + i * 125, 360 + (i % 2) * 8, 1.3, cs[i]);
    return s;
  },
  market(r, p = PAL.day) { // consumer: high-street shop fronts with awnings and shoppers
    let s = sky(p, 'h7') + sun(p, 1120, 80, 26) + `<rect y="330" width="${W}" height="70" fill="#cfc6b6"/>`;
    const aw = ['#d9534f', '#5b8fd8', '#5cb85c', '#e5b84a', '#a46fd0'];
    for (let i = 0; i < 5; i++) { const x = 420 + i * 158; s += `<rect x="${x}" y="150" width="150" height="180" fill="${['#efe6d6', '#e6dccb', '#f3ece0'][i % 3]}"/><rect x="${x + 14}" y="230" width="122" height="80" fill="#cfe3f3"/><path d="M${x + 6},210 h138 l-10,24 h-118z" fill="${aw[i]}"/>` + Array.from({ length: 6 }, (_, k) => `<rect x="${x + 10 + k * 23}" y="210" width="10" height="24" fill="#fff" opacity=".35"/>`).join('') + `<rect x="${x + 30}" y="168" width="90" height="22" fill="${p.ink}" opacity=".75"/>`; }
    return s + person(560, 372, 1.3, '#2e2b4f') + person(760, 376, 1.4, '#b4655a') + person(980, 372, 1.25, '#3d6b5a') + `<rect x="772" y="340" width="20" height="22" fill="#e5b84a"/><rect x="990" y="340" width="18" height="20" fill="#5b8fd8"/>`;
  },
  factory(r, p = PAL.dawn) { // business: a works with sawtooth roofs, chimneys and a loading bay
    let s = sky(p, 'h8') + sun(p, 1110, 110, 34) + `<rect y="320" width="${W}" height="80" fill="${p.mid}"/>`;
    s += `<rect x="440" y="220" width="620" height="100" fill="${p.near}"/>` + Array.from({ length: 10 }, (_, i) => `<path d="M${440 + i * 62},220 l62,-34 v34z" fill="${p.near}"/><path d="M${490 + i * 62},${193} v27" stroke="${p.glow}" stroke-width="8" opacity=".6"/>`).join('');
    s += `<rect x="900" y="110" width="22" height="110" fill="${p.ink}"/><rect x="950" y="140" width="18" height="80" fill="${p.ink}"/>` + cloud(930, 90, 0.9, '#fff', 0.6) + cloud(980, 115, 0.7, '#fff', 0.5);
    return s + Array.from({ length: 4 }, (_, i) => `<rect x="${480 + i * 90}" y="270" width="60" height="50" fill="${p.ink}" opacity=".6"/>`).join('') + truck(820, 352, 1.1, '#c0504d', '#e8e2d4');
  },
  // ---- demographics
  crowd(r, p = PAL.dawn) {
    let s = sky(p, 'h9') + sun(p, 1100, 110, 34) + hills(r, 330, 20, p.far, 3) + `<rect y="340" width="${W}" height="60" fill="${p.mid}"/>`;
    const cs = ['#2e2b4f', '#5a4e7a', '#3d6b5a', '#b4655a', '#6c7a99', '#c99a52', '#8a5a7a'];
    for (let row = 0; row < 3; row++) for (let i = 0; i < 16; i++) s += person(420 + i * 50 + (row % 2) * 25 + r() * 10, 300 + row * 28, 0.8 + row * 0.18 + r() * 0.12, cs[(i + row * 3) % 7]);
    return s;
  },
  family(r, p = PAL.day) { // age and births: three generations in a park, with a pram
    let s = sky(p, 'h10') + sun(p, 1110, 90, 30) + hills(r, 310, 30, p.far, 3) + `<rect y="330" width="${W}" height="70" fill="${p.near}"/>` + roundTree(1080, 334, 2.4, p.ground) + roundTree(470, 334, 2, p.ground);
    s += person(600, 380, 1.55, '#5a4e7a') + `<path d="M588,330 l-14,40" stroke="#5a4e7a" stroke-width="3"/>` + person(680, 380, 1.95, '#2e2b4f') + person(740, 380, 1.85, '#b4655a') + person(800, 380, 1.15, '#3d6b5a') + person(840, 380, 0.95, '#e5a84a');
    return s + `<g fill="${p.ink}"><path d="M900,350 a30,24 0 0 1 60,0z"/><rect x="896" y="350" width="70" height="10" rx="4"/><circle cx="908" cy="372" r="8"/><circle cx="954" cy="372" r="8"/><path d="M966,352 l20,-22" stroke="${p.ink}" stroke-width="4"/></g>`;
  },
  commute(r, p = PAL.dawn) { // income and work: a commuter train crossing into the city
    let s = sky(p, 'h11') + sun(p, 1080, 140, 36) + towers(r, 560, 1200, 280, 70, 190, p.far, p.glow, 30, 64) + water(p, 300);
    s += `<rect x="380" y="262" width="${W}" height="10" fill="${p.ink}"/>` + Array.from({ length: 9 }, (_, i) => `<path d="M${400 + i * 100},272 v40 M${400 + i * 100},272 q50,30 100,0" stroke="${p.ink}" stroke-width="5" fill="none"/>`).join('');
    for (let i = 0; i < 5; i++) s += `<rect x="${520 + i * 96}" y="226" width="90" height="34" rx="${i === 0 ? 12 : 4}" fill="${i === 0 ? '#c0504d' : '#e8e2d4'}"/>` + Array.from({ length: 5 }, (_, k) => `<rect x="${528 + i * 96 + k * 16}" y="234" width="10" height="10" fill="#5b6f9a"/>`).join('');
    return s;
  },
  campus(r, p = PAL.day) { // education and cities: a school with a bell tower, a city behind
    let s = sky(p, 'h12') + sun(p, 1110, 80, 28) + towers(r, 800, 1200, 300, 70, 190, p.far, null, 30, 60) + `<rect y="320" width="${W}" height="80" fill="${p.mid}"/>`;
    s += `<rect x="460" y="220" width="380" height="100" fill="#c98b6b"/><rect x="610" y="140" width="80" height="80" fill="#c98b6b"/><path d="M600,140 L650,96 L700,140z" fill="#7a4a3a"/><circle cx="650" cy="172" r="14" fill="#f3ece0"/>`;
    s += Array.from({ length: 2 }, (_, rr) => Array.from({ length: 8 }, (_, i) => `<rect x="${478 + i * 45}" y="${236 + rr * 40}" width="24" height="24" fill="#f3ece0"/>`).join('')).join('');
    return s + `<rect x="630" y="286" width="40" height="34" fill="#7a4a3a"/>` + person(560, 380, 1.1, '#3d6b5a') + person(590, 380, 1.0, '#b4655a') + person(880, 380, 1.15, '#2e2b4f') + roundTree(440, 324, 1.8, p.ground);
  },
  industries(r, p = PAL.day) { // jobs by industry: hospital, office, factory, shop and farm side by side
    let s = sky(p, 'h13') + sun(p, 1120, 80, 26) + `<rect y="330" width="${W}" height="70" fill="${p.mid}"/>`;
    s += `<rect x="430" y="210" width="130" height="120" fill="#f3ece0"/><rect x="480" y="226" width="30" height="10" fill="#d9534f"/><rect x="490" y="216" width="10" height="30" fill="#d9534f"/>`;
    s += `<rect x="590" y="110" width="90" height="220" fill="#6c7a99"/>` + Array.from({ length: 10 }, (_, i) => `<rect x="600" y="${122 + i * 20}" width="70" height="8" fill="#cfe3f3"/>`).join('');
    s += `<rect x="710" y="250" width="150" height="80" fill="${p.near}"/>` + [0, 1, 2].map((i) => `<path d="M${710 + i * 50},250 l50,-26 v26z" fill="${p.near}"/>`).join('') + `<rect x="830" y="190" width="14" height="60" fill="${p.ink}"/>`;
    s += `<rect x="890" y="260" width="110" height="70" fill="#efe6d6"/><path d="M884,260 h122 l-8,16 h-106z" fill="#5b8fd8"/>`;
    return s + `<rect x="1030" y="250" width="60" height="80" fill="#b4655a"/><path d="M1024,250 l36,-30 l36,30z" fill="#7a4a3a"/><rect x="1100" y="260" width="24" height="70" rx="12" fill="#c9c3b0"/>`;
  },
  // ---- energy
  pump(r, p = PAL.dusk) { // prices: a filling station with its price board lit
    let s = sky(p, 'h14') + sun(p, 1110, 230, 40) + ridge(r, 290, 20, 1, p.far) + `<rect y="320" width="${W}" height="80" fill="${p.ground}"/>`;
    s += `<rect x="560" y="170" width="440" height="22" fill="#f3ece0"/><rect x="580" y="192" width="12" height="128" fill="#f3ece0"/><rect x="970" y="192" width="12" height="128" fill="#f3ece0"/>`;
    for (let i = 0; i < 3; i++) s += `<rect x="${660 + i * 110}" y="250" width="40" height="70" rx="4" fill="#c0504d"/><rect x="${668 + i * 110}" y="260" width="24" height="16" fill="${p.glow}"/>`;
    s += `<rect x="460" y="150" width="70" height="170" fill="${p.near}"/><rect x="470" y="160" width="50" height="110" fill="${p.ink}"/>`;
    return s + [0, 1, 2].map((i) => `<rect x="476" y="${168 + i * 34}" width="38" height="24" fill="#ffcf6a" opacity=".9"/>`).join('') + `<rect x="580" y="194" width="400" height="6" fill="${p.glow}" opacity=".5"/>`;
  },
  power(r, p = PAL.dawn) { // futures curves: transmission lines running away over the hills
    let s = sky(p, 'h15') + sun(p, 1080, 150, 36) + ridge(r, 260, 40, 2, p.far) + hills(r, 320, 30, p.mid, 3);
    const xs = [470, 640, 800, 940, 1060, 1160], hs = [190, 150, 120, 96, 78, 64], ys = [370, 352, 338, 328, 320, 314];
    xs.forEach((x, i) => { s += pylon(x, ys[i], hs[i], p.ink); });
    for (let k = 0; k < 3; k++) { let d = ''; xs.forEach((x, i) => { const y = ys[i] - hs[i] * (0.78 - k * 0.1); d += i ? ` Q${(xs[i - 1] + x) / 2},${y + 20} ${x},${y}` : `M${x},${y}`; }); s += `<path d="${d}" stroke="${p.ink}" stroke-width="1.2" fill="none"/>`; }
    return s;
  },
  windsolar(r, p = PAL.day) { // energy flows: wind, solar, gas and a grid feeding a town
    let s = sky(p, 'h16') + sun(p, 1120, 80, 28) + ridge(r, 240, 50, 2, p.far) + hills(r, 310, 30, p.mid, 3) + `<rect y="330" width="${W}" height="70" fill="${p.near}"/>`;
    [[500, 300, 150, 10], [580, 306, 130, 50], [660, 312, 110, 80]].forEach(([x, y, h, a]) => { s += turbine(x, y, h, '#f3f3f3', a); });
    for (let i = 0; i < 5; i++) s += `<path d="M${740 + i * 44},350 l34,0 l-10,-22 l-34,0z" fill="#3f5f9a"/>`;
    s += column(980, 330, 22, 90, p.ink) + cloud(992, 220, 0.6, '#fff', 0.6) + tank(1030, 330, 50, 40, p.ink, p.far);
    return s + Array.from({ length: 4 }, (_, i) => house(1080 + i * 34, 330, 0.7, '#f0e2cf', '#b4655a', p.glow)).join('');
  },
  // ---- trade and the balance of payments
  port(r, p = PAL.day) { // trade in goods: a container ship under gantry cranes
    let s = sky(p, 'h17') + sun(p, 1100, 80, 28) + water(p, 300) + `<rect x="380" y="292" width="${W}" height="12" fill="#9a9a9a"/>`;
    const cc = ['#c0504d', '#3f6fb3', '#e5b84a', '#3d8a6a', '#8a5a9a', '#d98a3a'];
    s += `<path d="M450,330 l14,26 h470 l20,-26z" fill="${p.ink}"/>`;
    for (let row = 0; row < 3; row++) for (let i = 0; i < 9; i++) s += box(470 + i * 50, 330 - row * 24, 46, 22, cc[(i + row * 2) % 6]);
    s += gantry(560, 292, 200, '#d9534f') + gantry(800, 292, 200, '#d9534f');
    return s + Array.from({ length: 4 }, (_, row) => Array.from({ length: 3 }, (_, i) => box(1000 + i * 50, 292 - row * 22, 46, 20, cc[(i + row) % 6])).join('')).join('');
  },
  globe(r, p = PAL.dawn) { // balance of payments: money and goods moving round the world
    let s = sky(p, 'h18') + stars(r, 0) + `<circle cx="820" cy="250" r="170" fill="#9fc3e0"/>`;
    s += `<path d="M700,150 q40,-20 80,10 q30,30 -10,60 q-30,20 -20,60 q-40,10 -60,-40 q-30,-50 10,-90z M840,130 q60,-10 90,30 q20,40 -20,50 q-30,10 -50,-20 q-30,-30 -20,-60z M860,260 q40,0 50,40 q10,50 -30,80 q-30,-30 -40,-70 q0,-40 20,-50z" fill="#7fb07a"/>`;
    s += `<g fill="none" stroke="${p.ink}" stroke-width="2.5" stroke-dasharray="6 6"><path d="M560,210 Q820,20 1100,200"/><path d="M590,330 Q820,470 1080,320"/></g>`;
    return s + `<path d="M1090,196 l14,8 l-14,8z" fill="${p.ink}"/><path d="M590,330 l-14,-6 l4,14z" fill="${p.ink}"/>` + `<circle cx="700" cy="110" r="14" fill="#e8b85a" stroke="#b98a34" stroke-width="2"/><text x="700" y="115" font-size="14" text-anchor="middle" font-family="system-ui,sans-serif" fill="#7a5a20">$</text>`;
  },
  // ---- government
  capitol(r, p = PAL.dawn) { // the federal budget: the Capitol, with money coming in on one side and going out on the other
    let s = sky(p, 'h19') + sun(p, 1110, 110, 34) + hills(r, 340, 16, p.far, 3) + `<rect y="350" width="${W}" height="50" fill="${p.mid}"/>`;
    s += dome(880, 350, 360, '#e4d9c6', '#8a7f6c');
    s += coins(620, 380, 7, '#e8b85a', '#b98a34', 40) + coins(1130, 380, 11, '#e8b85a', '#b98a34', 40);
    s += `<g stroke="${p.ink}" stroke-width="2.5" fill="none" opacity=".7"><path d="M650,300 Q700,250 740,280"/><path d="M1020,280 Q1060,250 1100,290"/></g><path d="M740,280 l-12,-2 l6,-10z M1100,290 l-12,-3 l7,-9z" fill="${p.ink}" opacity=".7"/>`;
    return s + roundTree(560, 352, 1.6, p.ground);
  },
  statehouses(r, p = PAL.day) { // state finances: three statehouses, each with its own pile of tax revenue and of debt
    let s = sky(p, 'h40') + sun(p, 1120, 80, 28) + hills(r, 330, 14, p.far, 3) + `<rect y="352" width="${W}" height="48" fill="${p.mid}"/>`;
    [[680, 130, '#e4d9c6'], [905, 180, '#d9cfe3'], [1120, 120, '#d8e3cf']].forEach(([x, w, c]) => { s += dome(x, 352, w, c, '#857c6c'); });
    s += coins(785, 372, 5, '#e8b85a', '#b98a34', 30) + coins(1025, 372, 9, '#e8b85a', '#b98a34', 30) + coins(1190, 372, 4, '#e8b85a', '#b98a34', 26);
    return s + roundTree(590, 354, 1.5, p.ground);
  },
  ledger(r, p = PAL.day) { // revenue and spending mix: an open ledger with coin piles in and out
    let s = sky(p, 'h20') + `<rect y="320" width="${W}" height="80" fill="#c9b79a"/>`;
    s += `<path d="M520,330 L560,140 L800,130 L800,320z" fill="#f7f2e8" stroke="#9a8c74"/><path d="M800,320 L800,130 L1040,140 L1080,330z" fill="#f2ece0" stroke="#9a8c74"/>`;
    for (let i = 0; i < 9; i++) s += `<path d="M${575 + i * 0.5},${165 + i * 17} L780,${160 + i * 17}" stroke="#b9c4ea" stroke-width="2"/><path d="M820,${160 + i * 17} L${1025 + i * 3},${165 + i * 17}" stroke="#b9c4ea" stroke-width="2"/>`;
    s += [0, 1, 2, 3, 4, 5].map((i) => `<rect x="${600 + i * 28}" y="${300 - (i * 13 % 50) - 30}" width="18" height="${30 + (i * 13 % 50)}" fill="${['#5b8fd8', '#5cb85c', '#e5b84a'][i % 3]}"/>`).join('') + [0, 1, 2, 3, 4, 5].map((i) => `<rect x="${860 + i * 28}" y="${300 - (i * 17 % 60) - 30}" width="18" height="${30 + (i * 17 % 60)}" fill="${['#d9534f', '#a46fd0', '#f0ad4e'][i % 3]}"/>`).join('');
    return s + coins(470, 380, 6, '#e8b85a', '#b98a34', 44) + coins(1130, 380, 9, '#e8b85a', '#b98a34', 44);
  },
  blueprint(r) { // budgeted vs actual: a plan on drafting paper with a ruler and pencil
    let s = `<rect width="${W}" height="${H}" fill="#2f5f9a"/>` + Array.from({ length: 30 }, (_, i) => `<path d="M${i * 40},0 v${H} M0,${i * 40} h${W}" stroke="#fff" stroke-width=".5" opacity=".25"/>`).join('');
    s += `<g stroke="#fff" stroke-width="2.5" fill="none" opacity=".9"><path d="M520,320 L620,230 L720,260 L820,170 L920,200 L1020,120 L1120,150"/></g><g stroke="#ffd27a" stroke-width="3" fill="none" stroke-dasharray="9 7"><path d="M520,320 L620,250 L720,240 L820,210 L920,170 L1020,160 L1120,110"/></g>`;
    return s + `<rect x="560" y="340" width="520" height="30" fill="#e8d7a8" transform="rotate(-4 820 355)"/>` + Array.from({ length: 26 }, (_, i) => `<path d="M${570 + i * 20},${342 - i * 1.4} v${i % 5 ? 8 : 14}" stroke="#7a5a20" stroke-width="1.5"/>`).join('') + `<path d="M1080,90 l60,-60 l12,12 l-60,60 l-18,6z" fill="#f0ad4e"/>`;
  },
  debttower(r, p = PAL.dusk) { // debt: a coin tower that dwarfs the city
    let s = sky(p, 'h21') + sun(p, 1110, 260, 38) + towers(r, 420, 1200, 340, 50, 130, p.near, p.glow, 26, 50) + `<rect y="340" width="${W}" height="60" fill="${p.ground}"/>`;
    return s + coins(860, 338, 42, '#e8b85a', '#b98a34', 90) + `<rect x="840" y="30" width="40" height="8" rx="3" fill="#fff" opacity=".4"/>`;
  },
  patchwork(r, p = PAL.day) { // share of US GDP: a quilt of fields, each a state, seen from above the hills
    let s = sky(p, 'h22') + sun(p, 1110, 70, 26) + ridge(r, 175, 30, 1, p.far);
    const cs = ['#b9cf8f', '#d9c27a', '#8fb37a', '#c9a76f', '#a9c98f', '#e0cf8a', '#7fa36f'];
    for (let row = 0; row < 5; row++) for (let i = 0; i < 10; i++) { const y0 = 180 + row * 44, x0 = 360 + i * 86 - row * 12; s += `<path d="M${x0},${y0} l86,0 l-12,44 l-86,0z" fill="${cs[(i * 3 + row * 5) % 7]}" stroke="#f3ece0" stroke-width="2"/>`; }
    return s + `<path d="M380,400 Q760,300 1200,330" stroke="#f3ece0" stroke-width="6" fill="none"/>` + `<rect x="700" y="236" width="30" height="20" fill="#b4655a"/><path d="M696,236 l19,-14 l19,14z" fill="#7a4a3a"/>`;
  },
  // ---- global markets
  tickerboard(r, p = PAL.night) { // stocks: a market board of candlesticks over the city at night, an index line climbing
    let s = sky(p, 'h41') + towers(r, 460, 1200, 380, 40, 120, p.far, p.glow, 24, 50);
    s += `<rect x="560" y="60" width="600" height="230" rx="8" fill="#141a2e" stroke="#2e3a5c" stroke-width="3"/>`;
    for (let i = 1; i < 5; i++) s += `<path d="M570,${60 + i * 46} h580" stroke="#2e3a5c" stroke-width="1"/>`;
    let y = 220;
    for (let i = 0; i < 22; i++) { const o = y, c = Math.max(90, Math.min(270, y + (r() - 0.62) * 34)); const hi = Math.min(o, c) - 6 - r() * 10, lo = Math.max(o, c) + 6 + r() * 10, x = 585 + i * 26, up = c < o;
      s += `<path d="M${x},${hi} V${lo}" stroke="${up ? '#3fbf7f' : '#e0605a'}" stroke-width="1.6"/><rect x="${x - 6}" y="${Math.min(o, c)}" width="12" height="${Math.max(3, Math.abs(c - o))}" fill="${up ? '#3fbf7f' : '#e0605a'}"/>`; y = c; }
    s += ['S&P', 'NDX', 'N225', 'KOSPI'].map((t, i) => `<text x="${600 + i * 140}" y="${282}" font-size="13" font-family="system-ui,sans-serif" fill="#9fb0d8">${t} <tspan fill="#3fbf7f">▲</tspan></text>`).join('');
    return s + `<rect y="380" width="${W}" height="20" fill="${p.ground}"/>`;
  },
  bondladder(r, p = PAL.day) { // the Treasury curve: terraced steps from bills to 30-year bonds, each a stack of notes
    let s = sky(p, 'h43') + sun(p, 1040, 90, 34) + ridge(r, 250, 50, 2, p.far, 0.8) + ridge(r, 300, 30, 2, p.mid, 0.7);
    const ten = ['1M', '3M', '6M', '1Y', '2Y', '3Y', '5Y', '7Y', '10Y', '20Y', '30Y'];
    const x0 = 470, sw = 64;
    ten.forEach((t, i) => {
      const top = 330 - (40 + Math.log(i + 2) * 70);
      const x = x0 + i * sw;
      s += `<rect x="${x}" y="${f(top)}" width="${sw - 6}" height="${f(400 - top)}" fill="${i % 2 ? p.near : p.mid}"/>`;
      for (let k = 0; k < 3; k++) s += `<rect x="${x + 6}" y="${f(top - 9 - k * 9)}" width="${sw - 18}" height="7" rx="1.5" fill="#f4efe2" stroke="#b9ab88" stroke-width="1"/>`;
      s += `<text x="${x + (sw - 6) / 2}" y="${f(top + 26)}" font-size="15" text-anchor="middle" font-family="Red Hat Mono,monospace" fill="#f4efe2">${t}</text>`;
    });
    let d = '';
    ten.forEach((t, i) => { const y = 330 - (40 + Math.log(i + 2) * 70) - 40; d += `${i ? 'L' : 'M'}${x0 + i * sw + 29},${f(y)}`; });
    s += `<path d="${d}" fill="none" stroke="${p.sun}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
    return s + hills(r, 395, 10, p.ground, 3);
  },
  exchange(r, p = PAL.night) { // currencies: a bureau-de-change rate board with coins in a tray
    let s = sky(p, 'h44') + stars(r, 40) + ridge(r, 300, 40, 2, p.far, 0.9);
    s += `<rect x="660" y="70" width="510" height="250" rx="10" fill="#141830" stroke="#3b4277" stroke-width="4"/>`;
    const rows = [['EUR', '▲', '#5fbf8a'], ['JPY', '▼', '#e0705f'], ['GBP', '▲', '#5fbf8a'], ['CAD', '▼', '#e0705f'], ['CHF', '▲', '#5fbf8a']];
    rows.forEach(([c, a, col], i) => {
      const y = 112 + i * 44;
      s += `<text x="690" y="${y}" font-size="26" font-family="Red Hat Mono,monospace" fill="#ffd98a">${c}</text>`;
      s += `<text x="770" y="${y}" font-size="26" font-family="Red Hat Mono,monospace" fill="#cdd3f5">/ USD</text>`;
      for (let k = 0; k < 4; k++) s += `<rect x="${890 + k * 46}" y="${y - 26}" width="38" height="32" rx="3" fill="#232a52"/>`;
      s += `<text x="${1120}" y="${y}" font-size="24" text-anchor="middle" fill="${col}">${a}</text>`;
    });
    s += `<rect x="440" y="330" width="740" height="70" fill="${p.ground}"/>`;
    const coin = (x, y, rr, c) => `<ellipse cx="${x}" cy="${y}" rx="${rr}" ry="${f(rr * 0.42)}" fill="${c}" stroke="#7a5a24" stroke-width="1.5"/>`;
    for (let i = 0; i < 9; i++) s += coin(f(660 + i * 58 + r() * 10), f(360 + r() * 12), f(18 + r() * 8), i % 3 ? '#e8b85a' : '#c9ccd6');
    return s;
  },
  vault(r, p = PAL.dusk) { // gold and the dollar: an open vault door, stacked gold bars and a dollar note
    let s = sky(p, 'h42') + `<rect x="420" y="60" width="780" height="340" fill="#3a3550"/><rect x="420" y="330" width="780" height="70" fill="#2a2638"/>`;
    s += `<circle cx="1060" cy="190" r="120" fill="#6b6680" stroke="#4a4560" stroke-width="10"/><circle cx="1060" cy="190" r="34" fill="#4a4560"/>` + [0, 60, 120].map((a) => `<rect x="1056" y="80" width="8" height="220" fill="#4a4560" transform="rotate(${a} 1060 190)"/>`).join('');
    const bar = (x, y) => `<path d="M${x},${y} l10,-22 h70 l10,22 z" fill="#e8b85a" stroke="#b98a34" stroke-width="1.5"/><path d="M${x + 12},${y - 20} h66" stroke="#f6d98a" stroke-width="2"/>`;
    for (let row = 0; row < 4; row++) for (let i = 0; i < 5 - row; i++) s += bar(560 + i * 92 + row * 46, 330 - row * 24);
    s += `<g transform="rotate(-8 640 160)"><rect x="560" y="120" width="170" height="78" rx="4" fill="#cfe3c4" stroke="#6f9a62" stroke-width="2"/><circle cx="645" cy="159" r="22" fill="none" stroke="#6f9a62" stroke-width="2"/><text x="645" y="166" font-size="22" text-anchor="middle" font-family="Georgia,serif" fill="#4d7a40">$</text></g>`;
    return s;
  },
  // ---- rates, liquidity and the outlook
  curveroad(r, p = PAL.dawn) { // yields and the curve: a road that climbs steeply, then flattens, like a yield curve
    let s = sky(p, 'h23') + sun(p, 1110, 110, 32) + ridge(r, 220, 40, 2, p.far);
    s += `<path d="M380,400 C520,250 640,190 820,170 S1100,150 1200,148 L1200,400z" fill="${p.mid}"/><path d="M380,400 C520,262 650,204 820,184 S1100,166 1200,164" stroke="#f3ece0" stroke-width="16" fill="none"/><path d="M380,400 C520,262 650,204 820,184 S1100,166 1200,164" stroke="${p.ink}" stroke-width="2" stroke-dasharray="14 12" fill="none" opacity=".6"/>`;
    return s + ['3M', '2Y', '10Y', '30Y'].map((t, i) => { const x = [520, 680, 900, 1120][i], y = [272, 210, 172, 160][i]; return `<rect x="${x - 3}" y="${y - 44}" width="4" height="40" fill="${p.ink}"/><rect x="${x - 22}" y="${y - 62}" width="44" height="20" rx="3" fill="#3d8a6a"/><text x="${x}" y="${y - 48}" font-size="12" text-anchor="middle" font-family="system-ui,sans-serif" fill="#fff">${t}</text>`; }).join('');
  },
  lighthouse(r, p = PAL.dusk) { // policy, spreads and credit: a lighthouse guiding ships through rough water
    let s = sky(p, 'h24') + sun(p, 1060, 250, 30) + water(p, 300) + `<path d="M880,300 q40,-50 120,-40 q60,10 80,40z" fill="${p.near}"/>`;
    s += `<path d="M940,262 L952,110 h36 L1000,262z" fill="#f3ece0"/><rect x="948" y="150" width="44" height="18" fill="#c0504d"/><rect x="948" y="200" width="48" height="18" fill="#c0504d"/><rect x="950" y="86" width="40" height="24" fill="${p.ink}"/><rect x="956" y="90" width="28" height="16" fill="${p.glow}"/><path d="M970,98 L600,40 L600,150z" fill="${p.glow}" opacity=".35"/>`;
    return s + `<path d="M560,320 l10,14 h110 l10,-14z" fill="${p.ink}"/><rect x="600" y="298" width="40" height="22" fill="#e8e2d4"/>`;
  },
  waterfall(r, p = PAL.day) { // liquidity: water pouring from a high basin through a sluice into the river below
    let s = sky(p, 'h25') + sun(p, 1110, 80, 28) + ridge(r, 150, 40, 2, p.far);
    s += `<path d="M380,190 L1200,170 L1200,230 L380,250z" fill="${p.mid}"/><path d="M380,186 L760,180 L760,196 L380,204z" fill="${p.water}"/>`;
    s += `<path d="M760,182 C790,190 800,260 806,330 L860,330 C850,250 830,196 790,182z" fill="${p.water}"/>` + Array.from({ length: 6 }, (_, i) => `<path d="M${780 + i * 10},${200} C${790 + i * 10},260 ${796 + i * 10},300 ${800 + i * 10},330" stroke="#fff" stroke-width="1.5" fill="none" opacity=".6"/>`).join('');
    s += `<rect y="300" width="${W}" height="100" fill="${p.near}"/>` + water(p, 330);
    return s + `<ellipse cx="830" cy="334" rx="70" ry="10" fill="#fff" opacity=".6"/>` + Array.from({ length: 6 }, (_, i) => tree(430 + i * 60, 300, 1.2, p.ground)).join('');
  },
  telescope(r, p = PAL.night) { // the 2027 outlook: a telescope on a hill looking out to the dawn
    let s = sky(p, 'h26') + stars(r, 80) + `<rect x="0" y="0" width="${W}" height="${H}" fill="url(#h26b)"/><defs><linearGradient id="h26b" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#f2b58f" stop-opacity=".55"/><stop offset=".6" stop-color="#f2b58f" stop-opacity="0"/></linearGradient></defs>`;
    s += hills(r, 330, 40, p.mid, 3) + `<path d="M700,330 q160,-90 320,0z" fill="${p.near}"/>`;
    return s + `<g fill="${p.ink}"><path d="M850,262 l-24,40 M850,262 l24,40 M850,262 v40" stroke="${p.ink}" stroke-width="5"/><rect x="820" y="230" width="120" height="22" rx="8" transform="rotate(-24 850 248)"/><rect x="930" y="198" width="36" height="28" rx="6" transform="rotate(-24 850 248)"/></g>`;
  },
  banks(r, p = PAL.dawn) { // side by side: a row of bank fronts, each with its own forecast flag
    let s = sky(p, 'h27') + sun(p, 1120, 80, 26) + `<rect y="340" width="${W}" height="60" fill="${p.mid}"/>`;
    const fl = ['#c0504d', '#3f6fb3', '#e5b84a', '#3d8a6a'];
    for (let i = 0; i < 4; i++) { const x = 430 + i * 190; s += bank(x, 340, 150, 110 - (i % 2) * 14, '#efe8dc', p.near) + `<rect x="${x + 72}" y="${150 - (i % 2) * 14}" width="3" height="60" fill="${p.ink}"/><path d="M${x + 75},${152 - (i % 2) * 14} h36 v22 h-36z" fill="${fl[i]}"/>`; }
    return s;
  },

  // Well decline curves: a drilling rig, then pumpjacks that fade and shrink, the way a well's output falls
  wells(r, p = PAL.desert) {
    let s = sky(p, 'g17') + sun(p, 1110, 110, 34) + ridge(r, 270, 30, 1, p.far, 0.9) + `<rect y="300" width="${W}" height="100" fill="${p.mid}"/>`;
    s += `<g stroke="${p.ink}" stroke-width="3" fill="none"><path d="M470,330 L500,110 L530,330 M480,260 h40 M487,200 h26 M493,150 h14 M478,300 L522,230 M522,300 L478,230"/></g><rect x="455" y="328" width="90" height="8" fill="${p.ink}"/>`;
    [[610, 335, 1.35, 1], [760, 330, 1.12, 0.78], [890, 326, 0.92, 0.56], [1000, 323, 0.76, 0.38], [1095, 321, 0.62, 0.24]].forEach(([x, y, sc, op], i) => { s += `<g opacity="${op}">${pumpjack(x, y, sc, p.ink, i % 2 ? -6 : 6)}</g>`; });
    return s + `<path d="M560,370 C700,372 760,382 900,386 S1100,390 1200,391" stroke="${p.sun}" stroke-width="4" fill="none" opacity=".9"/>`;
  },
  // Yields and costs: a balance, interest earned on one pan outweighing interest paid on the other
  balance(r, p = PAL.dawn) {
    let s = sky(p, 'g18') + sun(p, 1110, 90, 30) + hills(r, 330, 26, p.far, 3) + `<rect y="350" width="${W}" height="50" fill="${p.mid}"/>`;
    const cx = 910, gold = '#e8b85a', edge = '#b98a34';
    s += `<rect x="${cx - 5}" y="120" width="10" height="230" fill="${p.ink}"/><rect x="${cx - 60}" y="342" width="120" height="10" rx="4" fill="${p.ink}"/><circle cx="${cx}" cy="120" r="10" fill="${p.ink}"/>`;
    s += `<g transform="rotate(-9 ${cx} 128)"><rect x="${cx - 175}" y="124" width="350" height="8" rx="4" fill="${p.ink}"/>`
      + `<path d="M${cx - 165},132 L${cx - 215},230 M${cx - 165},132 L${cx - 115},230 M${cx + 165},132 L${cx + 115},230 M${cx + 165},132 L${cx + 215},230" stroke="${p.ink}" stroke-width="2"/>`
      + `<path d="M${cx - 227},230 h124 q-10,24 -62,24 q-52,0 -62,-24z" fill="${p.ink}"/><path d="M${cx + 103},230 h124 q-10,24 -62,24 q-52,0 -62,-24z" fill="${p.ink}"/>`
      + coins(cx - 165 - 26, 224, 6, gold, edge, 40) + coins(cx - 165 + 22, 224, 4, gold, edge, 40) + coins(cx + 165, 224, 2, '#cfd3e0', '#8f95ab', 40)
      + `<text x="${cx - 165}" y="282" text-anchor="middle" font-size="19" font-family="system-ui,sans-serif" font-weight="700" fill="${p.ink}" opacity=".7">earned</text><text x="${cx + 165}" y="282" text-anchor="middle" font-size="19" font-family="system-ui,sans-serif" font-weight="700" fill="${p.ink}" opacity=".7">paid</text></g>`;
    return s;
  },
  // Neutral rate: the same balance, level, with nothing outweighing anything
  level(r, p = PAL.dawn) {
    let s = sky(p, 'g19') + sun(p, 1110, 90, 30) + hills(r, 330, 26, p.far, 3) + `<rect y="350" width="${W}" height="50" fill="${p.mid}"/>`;
    const cx = 910, gold = '#e8b85a', edge = '#b98a34';
    s += `<rect x="${cx - 5}" y="120" width="10" height="230" fill="${p.ink}"/><rect x="${cx - 60}" y="342" width="120" height="10" rx="4" fill="${p.ink}"/><circle cx="${cx}" cy="120" r="10" fill="${p.ink}"/>`;
    s += `<g transform="rotate(0 ${cx} 128)"><rect x="${cx - 175}" y="124" width="350" height="8" rx="4" fill="${p.ink}"/>`
      + `<path d="M${cx - 165},132 L${cx - 215},230 M${cx - 165},132 L${cx - 115},230 M${cx + 165},132 L${cx + 115},230 M${cx + 165},132 L${cx + 215},230" stroke="${p.ink}" stroke-width="2"/>`
      + `<path d="M${cx - 227},230 h124 q-10,24 -62,24 q-52,0 -62,-24z" fill="${p.ink}"/><path d="M${cx + 103},230 h124 q-10,24 -62,24 q-52,0 -62,-24z" fill="${p.ink}"/>`
      + coins(cx - 165, 224, 5, gold, edge, 40) + coins(cx + 165, 224, 5, gold, edge, 40) + `</g>`;
    return s;
  },
  // Profitability: a bank front with stacks of coins rising beside it like a bar chart
  profits(r, p = PAL.dawn) {
    let s = sky(p, 'g19') + sun(p, 1100, 100, 40) + cloud(860, 80, 1, '#fff', 0.6) + `<rect y="340" width="${W}" height="60" fill="${p.mid}"/>`;
    s += bank(470, 340, 250, 120, '#efe8dc', p.near);
    const gold = '#e8b85a', edge = '#b98a34';
    [5, 8, 7, 11, 14, 18].forEach((n, i) => { s += coins(800 + i * 66, 336, n, gold, edge, 46); });
    return s + `<path d="M780,230 L1150,150" stroke="${p.ink}" stroke-width="3" stroke-dasharray="8 6" opacity=".45"/><path d="M1150,150 l-18,0 l10,14z" fill="${p.ink}" opacity=".45"/>`;
  },
  // Deposit rates: a savings jar of coins with a seedling growing from it, set against the bank's own tall stack
  savings(r, p = PAL.day) {
    let s = sky(p, 'g20') + sun(p, 1110, 90, 32) + hills(r, 320, 26, p.far, 3) + `<rect y="345" width="${W}" height="55" fill="${p.mid}"/>`;
    const gold = '#e8b85a', edge = '#b98a34';
    s += `<path d="M640,180 h120 v20 q20,10 20,40 v100 q0,10 -10,10 h-140 q-10,0 -10,-10 v-100 q0,-30 20,-40z" fill="#dff0f6" opacity=".75" stroke="${p.ink}" stroke-width="2"/>`;
    for (let i = 0; i < 9; i++) s += `<ellipse cx="${670 + (i % 3) * 30}" cy="${332 - Math.floor(i / 3) * 12}" rx="18" ry="6" fill="${gold}" stroke="${edge}"/>`;
    s += `<path d="M700,180 C700,150 702,130 704,108" stroke="#4f8a5b" stroke-width="4" fill="none"/><path d="M704,120 q-30,-10 -36,-34 q30,4 36,34z M704,112 q26,-14 40,-38 q-30,4 -40,38z" fill="#6fae6d"/>`;
    s += `<rect x="630" y="170" width="140" height="14" rx="5" fill="${p.ink}" opacity=".8"/>`;
    s += coins(960, 340, 22, '#cfd3e0', '#8f95ab', 50) + `<text x="930" y="372" font-size="16" font-family="system-ui,sans-serif" fill="${p.ink}" opacity=".6">policy rate</text><text x="665" y="372" font-size="16" font-family="system-ui,sans-serif" fill="${p.ink}" opacity=".6">savers</text>`;
    return s;
  },

  skyline(r, p = PAL.dusk) {
    return sky(p, 'g1') + sun(p, 930, 190, 46) + cloud(780, 90, 1.2, '#fff', 0.35) + ridge(r, 300, 30, 2, p.far)
      + towers(r, 380, 1200, 330, 60, 170, p.mid, null) + towers(r, 420, 1200, 350, 80, 230, p.near, p.glow) + `<rect y="350" width="${W}" height="50" fill="${p.ground}"/>`;
  },
  river(r, p = PAL.dawn) {
    return sky(p, 'g2') + sun(p, 1010, 150, 40) + cloud(600, 80, 1, '#fff', 0.5) + towers(r, 360, 1200, 280, 60, 200, p.mid, null, 30, 70)
      + towers(r, 400, 1200, 290, 40, 140, p.near, p.glow) + water(p, 290) + `<path d="M380,300 Q800,262 1200,300" stroke="${p.ink}" stroke-width="4" fill="none" opacity=".5"/>`;
  },
  build(r, p = PAL.day) {
    let s = sky(p, 'g3') + sun(p, 1080, 90, 34) + cloud(860, 110, 1.3, '#fff', 0.7) + hills(r, 300, 50, p.far, 3) + crane(900, 330, 210, p.ink);
    for (let i = 0; i < 9; i++) s += house(430 + i * 82, 340 - (i % 2) * 6, 1.25, ['#f0e2cf', '#e7d3c0', '#dde3ea'][i % 3], ['#b4655a', '#6c7a99', '#8a6a52'][i % 3], p.glow);
    return s + `<rect y="338" width="${W}" height="62" fill="${p.near}"/>` + Array.from({ length: 6 }, (_, i) => roundTree(470 + i * 130, 340, 1.1, p.ground)).join('');
  },
  reservoir(r, p = PAL.day) {
    return sky(p, 'g4') + sun(p, 760, 90, 30) + ridge(r, 220, 70, 3, p.far) + ridge(r, 250, 50, 2, p.mid) + water(p, 255)
      + `<path d="M520,255 L1200,255 L1200,300 L560,300 Z" fill="${p.ink}" opacity=".12"/><rect x="540" y="260" width="660" height="34" fill="#d9d4c8"/>` + Array.from({ length: 12 }, (_, i) => `<rect x="${560 + i * 54}" y="266" width="30" height="22" fill="#bdb6a6"/>`).join('')
      + `<rect y="294" width="${W}" height="106" fill="${p.near}"/><path d="M700,294 q80,40 160,106 h80 q-60,-70 -150,-106z" fill="${p.water}" opacity=".8"/>` + Array.from({ length: 8 }, (_, i) => tree(420 + i * 100 + (i % 2) * 30, 330 + (i % 3) * 10, 1.2, p.ground)).join('');
  },
  harvest(r, p = PAL.dawn) {
    let s = sky(p, 'g5') + sun(p, 880, 210, 52) + hills(r, 260, 40, p.far, 3) + hills(r, 290, 30, '#d8b77a', 4);
    for (let i = 0; i < 26; i++) s += `<path d="M${380 + i * 32},400 Q${400 + i * 32},${300 + (i % 3) * 6} ${420 + i * 34},290" stroke="#c99a52" stroke-width="10" fill="none" opacity=".55"/>`;
    return s + `<rect x="960" y="250" width="70" height="50" fill="${p.near}"/><path d="M950,250 L995,215 L1040,250 Z" fill="#b4655a"/>` + roundTree(1090, 300, 1.6, p.near);
  },
  terraces(r, p = PAL.dawn) {
    let s = sky(p, 'g6') + sun(p, 960, 130, 44) + cloud(700, 70, 1, '#fff', 0.5);
    for (let i = 0; i < 6; i++) s += `<path d="M${360 + i * 20},${400} Q${700},${170 + i * 40} 1200,${150 + i * 42} L1200,400 Z" fill="${['#c9d6b0', '#a9c18f', '#8aab76', '#6f9462', '#587d52', '#456446'][i]}"/>`;
    return s;
  },
  lake(r, p = PAL.dawn) {
    return sky(p, 'g7') + sun(p, 900, 200, 38) + ridge(r, 220, 60, 2, p.far, 0.9) + ridge(r, 250, 40, 1, p.mid) + water(p, 260)
      + `<path d="M760,300 q40,10 90,0 l-8,10 h-74z" fill="${p.ink}"/><line x1="805" y1="300" x2="805" y2="262" stroke="${p.ink}" stroke-width="2"/><path d="M806,264 l26,30 h-26z" fill="#fff" opacity=".85"/>` + `<ellipse cx="900" cy="275" rx="90" ry="5" fill="${p.glow}" opacity=".5"/>`;
  },
  street(r, p = PAL.night) {
    let s = sky(p, 'g8') + stars(r, 50) + sun(p, 1050, 70, 22) + towers(r, 360, 1200, 310, 80, 220, p.mid, p.glow, 40, 90) + `<rect y="310" width="${W}" height="90" fill="${p.ground}"/>`;
    const neon = ['#ff7aa8', '#7ad6ff', '#ffd27a', '#9effa1'];
    for (let i = 0; i < 7; i++) s += `<rect x="${420 + i * 110}" y="282" width="90" height="28" fill="${p.near}"/><rect x="${430 + i * 110}" y="290" width="70" height="6" rx="3" fill="${neon[i % 4]}" opacity=".9"/><rect x="${430 + i * 110}" y="288" width="70" height="10" rx="5" fill="${neon[i % 4]}" opacity=".2"/>`;
    return s + `<rect x="430" y="355" width="${W}" height="3" fill="${p.glow}" opacity=".4"/>`;
  },
  storm(r, p = PAL.storm) {
    return sky(p, 'g9') + cloud(700, 90, 2.6, '#7d8597', 0.9) + cloud(980, 70, 2.2, '#6c7487', 0.9) + cloud(1120, 120, 1.8, '#858da0', 0.8) + rain(r, '#5c6478', 110)
      + `<path d="M930,120 l-24,48 h18 l-14,40 l40,-58 h-20 l16,-30z" fill="#f6e9b0"/>` + hills(r, 300, 40, p.mid, 3) + hills(r, 330, 30, p.near, 4) + Array.from({ length: 7 }, (_, i) => tree(450 + i * 110, 345, 1.3, p.ground)).join('');
  },
  suburb(r, p = PAL.dusk) {
    let s = sky(p, 'g10') + sun(p, 920, 230, 50) + hills(r, 290, 30, p.far, 3);
    for (let i = 0; i < 8; i++) s += house(420 + i * 96, 330 - (i % 3) * 8, 1.45, p.mid, p.near, p.glow) + roundTree(500 + i * 96, 334, 1.2, p.ground);
    return s + `<rect y="330" width="${W}" height="70" fill="${p.ground}"/><rect x="380" y="360" width="${W}" height="6" fill="${p.glow}" opacity=".25"/>`;
  },
  oilfield(r, p = PAL.desert) {
    let s = sky(p, 'g11') + sun(p, 960, 200, 56) + ridge(r, 270, 40, 1, p.far, 0.9) + `<rect y="300" width="${W}" height="100" fill="${p.mid}"/>`;
    [[520, 330, 1.3, 8], [720, 312, 0.9, -6], [880, 340, 1.6, 4], [1080, 318, 1.0, -8]].forEach(([x, y, sc, b]) => { s += pumpjack(x, y, sc, p.ink, b); });
    return s + `<rect y="340" width="${W}" height="60" fill="${p.near}" opacity=".6"/>`;
  },
  pipeline(r, p = PAL.day) {
    let s = sky(p, 'g12') + sun(p, 1080, 80, 30) + ridge(r, 200, 80, 3, p.far) + ridge(r, 240, 50, 2, p.mid) + `<rect y="280" width="${W}" height="120" fill="#d9caa0"/>`;
    s += `<path d="M380,330 Q700,300 1200,296" stroke="${p.ink}" stroke-width="9" fill="none"/>`;
    for (let i = 0; i < 9; i++) s += `<rect x="${420 + i * 88}" y="${318 - i * 2.6}" width="4" height="22" fill="${p.ink}"/>`;
    return s + Array.from({ length: 6 }, (_, i) => tree(450 + i * 140, 270, 1, p.near)).join('');
  },
  strata(r, p = PAL.day) {
    let s = sky(p, 'g13') + sun(p, 1060, 70, 28) + ridge(r, 160, 40, 2, p.far);
    const bands = ['#d9c39a', '#c7a679', '#b38a62', '#8e6c55', '#6e5648', '#4f3f39'];
    bands.forEach((c, i) => { let d = `M0,${190 + i * 36}`; for (let x = 0; x <= W; x += 60) d += `L${x},${f(190 + i * 36 + 14 * Math.sin(x / 210 + i * 0.7))}`; s += `<path d="${d}L${W},${H}L0,${H}Z" fill="${c}"/>`; });
    s += `<path d="M0,190 L${W},190 L${W},175 Q900,160 600,182 T0,176Z" fill="#7da069"/>`;
    return s + pumpjack(880, 188, 0.9, p.ink, 4) + `<line x1="905" y1="190" x2="905" y2="380" stroke="${p.ink}" stroke-width="2" stroke-dasharray="6 4"/><path d="M905,380 h170" stroke="${p.ink}" stroke-width="2" stroke-dasharray="6 4"/>`;
  },
  refinery(r, p = PAL.dusk) {
    let s = sky(p, 'g14') + sun(p, 1080, 230, 40) + ridge(r, 290, 20, 1, p.far);
    s += column(560, 330, 26, 170, p.near) + column(610, 330, 20, 130, p.near) + column(760, 330, 30, 200, p.near) + column(820, 330, 18, 110, p.near);
    s += tank(880, 330, 70, 50, p.mid, p.far) + tank(960, 330, 60, 42, p.mid, p.far) + tank(470, 330, 66, 46, p.mid, p.far);
    s += `<path d="M560,250 h230 M590,280 h260" stroke="${p.near}" stroke-width="4"/>` + flare(700, 330, 210, p.near, '#ffb25c');
    return s + `<rect y="330" width="${W}" height="70" fill="${p.ground}"/>` + Array.from({ length: 30 }, (_, i) => `<circle cx="${480 + (i * 23) % 560}" cy="${200 + (i * 37) % 120}" r="1.6" fill="${p.glow}" opacity=".8"/>`).join('');
  },
  harbor(r, p = PAL.dawn) {
    let s = sky(p, 'g15') + sun(p, 760, 170, 36) + cloud(1000, 90, 1.2, '#fff', 0.5) + ridge(r, 250, 24, 1, p.far);
    s += tank(1000, 262, 64, 30, p.mid, p.far) + tank(1075, 262, 64, 30, p.mid, p.far) + `<rect x="990" y="262" width="210" height="8" fill="${p.near}"/>`;
    return s + water(p, 262) + ship(560, 312, 1.45, p.ink, '#f3efe6', '#e8e2d4') + `<ellipse cx="760" cy="300" rx="140" ry="6" fill="${p.glow}" opacity=".35"/>`;
  },
  tankfarm(r, p = PAL.night) {
    let s = sky(p, 'g16') + stars(r, 70) + sun(p, 1060, 80, 20) + ridge(r, 280, 20, 1, p.far);
    for (let i = 0; i < 7; i++) s += tank(440 + i * 105, 340, 84 - (i % 3) * 10, 52 + (i % 2) * 14, p.mid, p.far);
    return s + `<rect y="340" width="${W}" height="60" fill="${p.ground}"/>` + Array.from({ length: 9 }, (_, i) => `<circle cx="${470 + i * 85}" cy="${290 - (i % 2) * 14}" r="2" fill="${p.glow}"/>`).join('');
  },
};

// SVG markup for a scene; seed keeps the random bits stable
export function scene(name, seed = 7) {
  const fn = SCENES[name] || SCENES.skyline;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMid slice" xmlns="http://www.w3.org/2000/svg">${fn(rng(seed))}</svg>`;
}

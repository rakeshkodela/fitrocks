/* Draws the exercise illustrations.
   Each exercise has two poses (a, b). Hands, feet, hips and shoulders are blended
   between them, and elbows and knees are solved so limb lengths stay constant. */
(function () {
  const UA = 25, FA = 24, TH = 35, SN = 33;
  const lerp = (a, b, t) =>
    Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], t))
    : typeof a === 'number' ? a + (b - a) * t
    : a && typeof a === 'object' ? Object.fromEntries(Object.keys(a).map(k => [k, lerp(a[k], b[k] ?? a[k], t)]))
    : a;
  const n = v => Math.round(v * 10) / 10;

  // Two-bone solver: returns [joint, end]
  function ik(p, q, l1, l2, sign) {
    let dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy) || 0.01;
    const max = l1 + l2 - 0.2, min = Math.abs(l1 - l2) + 0.5;
    if (d > max) { q = [p[0] + dx / d * max, p[1] + dy / d * max]; dx = q[0] - p[0]; dy = q[1] - p[1]; d = max; }
    const dd = Math.max(d, min);
    const along = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd);
    const h = Math.sqrt(Math.max(0, l1 * l1 - along * along)) * sign;
    const ux = dx / d, uy = dy / d;
    return [[p[0] + ux * along - uy * h, p[1] + uy * along + ux * h], q];
  }
  const polar = (p, deg, l) => [p[0] + Math.sin(deg * Math.PI / 180) * l, p[1] + Math.cos(deg * Math.PI / 180) * l];
  const seg = (p, q, w, c) => `<line x1="${n(p[0])}" y1="${n(p[1])}" x2="${n(q[0])}" y2="${n(q[1])}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
  const G = 'var(--gear)', G2 = 'var(--gear-2)', B = 'var(--fig)', F = 'var(--fig-far)';

  const dbell = p => `<rect x="${n(p[0] - 13)}" y="${n(p[1] - 6)}" width="26" height="12" rx="3.5" fill="${G2}"/><rect x="${n(p[0] - 5)}" y="${n(p[1] - 2.5)}" width="10" height="5" fill="${G}"/>`;
  const plate = (p, r) => `<circle cx="${n(p[0])}" cy="${n(p[1])}" r="${r}" fill="${G2}"/><circle cx="${n(p[0])}" cy="${n(p[1])}" r="${r - 4}" fill="none" stroke="${G}" stroke-width="1.5"/>`;
  const hub = p => `<circle cx="${n(p[0])}" cy="${n(p[1])}" r="4" fill="${G}"/>`;

  function side(f, p, col) {
    const hl = k => f.hl.includes(k) ? col : B;
    const eb = f.eb ?? 1, kn = f.kn ?? -1;
    let el, H;
    if (p.A) { el = polar(p.sh, p.A[0], UA); H = polar(el, p.A[1], FA); }
    else [el, H] = ik(p.sh, p.hand, UA, FA, eb);
    let k1, a1;
    if (p.L) { k1 = polar(p.hip, p.L[0], TH); a1 = polar(k1, p.L[1], SN); }
    else [k1, a1] = ik(p.hip, p.ank, TH, SN, kn);
    const toe = p.toe || [13, 5];
    const tl = Math.hypot(p.sh[0] - p.hip[0], p.sh[1] - p.hip[1]) || 1;
    const hd = p.hd || [(p.sh[0] - p.hip[0]) / tl * 18, (p.sh[1] - p.hip[1]) / tl * 18];
    const head = [p.sh[0] + hd[0], p.sh[1] + hd[1]];
    const barAt = p.bar || H;
    let o = '';
    if (f.cable) o += seg(f.cable, H, 2, G);
    if (f.lever) o += seg(f.lever, H, 5, G2);
    if (f.load === 'bar') o += plate(barAt, f.r || 19);
    if (f.load === 'backpad') { // sliding pad behind the back
      const ux = (p.sh[0] - p.hip[0]) / 42, uy = (p.sh[1] - p.hip[1]) / 42, q = [uy * 15, -ux * 15];
      o += seg([p.sh[0] + q[0], p.sh[1] + q[1]], [p.hip[0] + q[0], p.hip[1] + q[1]], 8, G2);
    }
    if (f.load === 'sled') { // foot plate square to the leg
      const dx = a1[0] - p.hip[0], dy = a1[1] - p.hip[1], d = Math.hypot(dx, dy), u = [dx / d, dy / d], c = [a1[0] + u[0] * 9, a1[1] + u[1] * 9];
      o += seg([c[0] + u[1] * 24, c[1] - u[0] * 24], [c[0] - u[1] * 14, c[1] + u[0] * 14], 7, G2) + plate([c[0] + u[0] * 17, c[1] + u[1] * 17], 14);
    }
    if (p.hand2) { const [e2, h2] = ik(p.sh, p.hand2, UA, FA, eb); o += seg(p.sh, e2, 10, F) + seg(e2, h2, 8, F); }
    if (p.ank2) {
      const [k2, a2] = ik(p.hip, p.ank2, TH, SN, kn), t2 = p.toe2 || toe;
      o += seg(p.hip, k2, 13, F) + seg(k2, a2, 10, F) + seg(a2, [a2[0] + t2[0], a2[1] + t2[1]], 7, F);
    }
    o += seg(p.sh, head, 8, B);
    o += seg(p.hip, p.sh, 19, hl('torso'));
    o += seg(k1, a1, 10.5, hl('shin')) + seg(a1, [a1[0] + toe[0], a1[1] + toe[1]], 7, B) + seg(p.hip, k1, 14, hl('thigh'));
    if (f.hl.includes('glute')) o += `<circle cx="${n(p.hip[0])}" cy="${n(p.hip[1])}" r="10.5" fill="${col}"/>`;
    o += `<circle cx="${n(head[0])}" cy="${n(head[1])}" r="10" fill="${B}"/>`;
    // a thin gap in the panel colour keeps the arm readable over the torso
    o += seg(p.sh, el, 13.5, 'var(--panel)') + seg(el, H, 11.5, 'var(--panel)');
    o += seg(el, H, 8, hl('farm')) + seg(p.sh, el, 10, hl('uarm'));
    if (f.hl.includes('delt')) o += `<circle cx="${n(p.sh[0])}" cy="${n(p.sh[1])}" r="8.5" fill="${col}"/>`;
    if (f.load === 'db') o += dbell(H);
    if (f.load === 'bar') o += hub(barAt);
    if (f.load === 'roller') o += `<circle cx="${n(a1[0] + f.rl[0])}" cy="${n(a1[1] + f.rl[1])}" r="7" fill="${G2}"/>`;
    if (f.load === 'grip') o += seg([H[0], H[1] - 7], [H[0], H[1] + 7], 5, G);
    return o;
  }

  function front(f, p, col) {
    const hl = k => f.hl.includes(k) ? col : B, cx = 120;
    const sw = 15, hw = 8, head = [cx, p.sy - (p.nk ?? 19)];
    let o = '', arms = '', hands = [];
    for (const m of [-1, 1]) {
      const sh = [cx + m * sw, p.sy], hip = [cx + m * hw, p.hy];
      const [el, H] = ik(sh, [cx + m * p.hand[0], p.hand[1]], UA, FA, (f.eb ?? 1) * -m);
      const foot = [cx + m * (p.ax ?? 11), p.ay];
      // standing or hanging legs seen from the front shorten instead of bowing out
      const k = f.seated ? 1 : Math.min(1, Math.hypot(foot[0] - hip[0], foot[1] - hip[1]) / (TH + SN) * 1.004);
      const [kn, an] = ik(hip, foot, TH * k, SN * k, -m);
      hands.push(H);
      o += seg(kn, an, 10.5, hl('shin')) + seg(an, [an[0] + m * 4, an[1] + 5], 8, B) + seg(hip, kn, 14, hl('thigh'));
      arms += seg(sh, el, 13, 'var(--panel)') + seg(el, H, 8, hl('farm')) + seg(sh, el, 10.5, hl('uarm'));
      if (f.hl.includes('delt')) arms += `<circle cx="${sh[0]}" cy="${n(sh[1])}" r="8.5" fill="${col}"/>`;
    }
    let pre = '', post = '';
    const y = hands[1][1];
    if (f.cables) pre += hands.map((h, i) => seg(f.cables[i], h, 2, G)).join('');
    if (f.load === 'bar') post += seg([38, y], [202, y], 4, G) + [44, 196].map(x => `<rect x="${x - 5}" y="${n(y - 19)}" width="10" height="38" rx="3" fill="${G2}"/>`).join('');
    if (f.load === 'pull') { pre += seg([120, 6], [120, y], 2, G); post += seg([68, y], [172, y], 4.5, G); }
    if (f.load === 'db') post += hands.map(dbell).join('');
    if (f.load === 'grip') post += hands.map(h => seg([h[0], h[1] - 7], [h[0], h[1] + 7], 5, G)).join('');
    const torso = `<path d="M${cx - 13} ${n(p.sy + 1)}L${cx + 13} ${n(p.sy + 1)}L${cx + 7} ${n(p.hy - 1)}L${cx - 7} ${n(p.hy - 1)}Z" fill="${hl('torso')}" stroke="${hl('torso')}" stroke-width="11" stroke-linejoin="round"/>`;
    const chest = f.hl.includes('chest') ? `<path d="M${cx - 13} ${n(p.sy + 3)}h26l-3 13h-20Z" fill="${col}" stroke="${col}" stroke-width="7" stroke-linejoin="round"/>` : '';
    const traps = f.hl.includes('traps') ? `<path d="M${cx} ${n(p.sy - 11)}L${cx + 15} ${n(p.sy)}L${cx} ${n(p.sy + 14)}L${cx - 15} ${n(p.sy)}Z" fill="${col}" stroke="${col}" stroke-width="5" stroke-linejoin="round"/>` : '';
    return pre + o + torso + chest + seg([cx, p.sy], head, 9, B) + traps + `<circle cx="${cx}" cy="${n(head[1])}" r="10.5" fill="${B}"/>` + arms + post;
  }

  const FLOOR = '<line x1="16" y1="181.500" x2="224" y2="181.500" stroke="var(--gear)" stroke-width="2" stroke-linecap="round" opacity=".6"/>';
  const body = (f, t, col) => (f.view === 'front' ? front : side)(f, lerp(f.a, f.b, t), col);

  window.Figure = {
    // Still: faint start position behind the end position
    still(f, col) {
      return `<svg viewBox="0 0 240 190" aria-hidden="true">${FLOOR}${f.bg || ''}<g opacity=".28">${body(f, 0, col)}</g>${body(f, 1, col)}</svg>`;
    },
    frame(f, col, t) { return FLOOR + (f.bg || '') + body(f, t, col); }
  };
})();

// Illustrations originales des cartes du menu (SVG, viewBox 200x200, plein cadre, preserveAspectRatio slice).
// Le titre de la carte est posé en bas à gauche (~35 % de la hauteur) : le sujet reste dans les 65 % du haut.
// Dans la fiche du jeu (format 2:1) seule la bande y = 50..150 est visible : le cœur de l'action y est centré.
const K = '#1b1b2f';
const RED = '#ff5a4f', RED_D = '#d23a32', BLUE = '#22b3f5', BLUE_D = '#0f86c2', SKIN = '#ffe2bf';
const S = (w = 5) => `stroke="${K}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;

// Membre "à gros contour" : trait sombre épais puis trait de couleur par-dessus
const limb = (pts, w, c, o = 6) => {
  const d = 'M' + pts.map(p => p.join(' ')).join('L');
  return `<path d="${d}" fill="none" stroke="${K}" stroke-width="${w + o}" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
};
const lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
// jambe : hanche -> genou -> pied, short de l'équipe, chaussette blanche, chaussure noire
const leg = (hip, knee, foot, team, w = 10) => {
  const end = lerp(knee, foot, .7), sock = lerp(knee, foot, .9);
  return limb([lerp(hip, knee, .55), knee, end], w, SKIN) + limb([end, sock], w, '#ffffff') +
    limb([sock, lerp(knee, foot, 1.08)], w + 3, K, 2) + limb([hip, lerp(hip, knee, .55)], w + 5, team);
};
// tête : peau, cheveux (angle = direction du haut du crâne, en degrés), œil
// span = demi-ouverture de la calotte en degrés (70 = cheveux courts, 179 = cagoule)
const head = (x, y, r, ang, eye, hair = K, extra = '', span = 72) => {
  const a = (ang - 90) * Math.PI / 180, d = span * Math.PI / 180, P = t => `${(x + Math.cos(t) * r).toFixed(2)} ${(y + Math.sin(t) * r).toFixed(2)}`;
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${SKIN}"/>` +
  `<path d="M${P(a - d)}A${r} ${r} 0 ${span > 90 ? 1 : 0} 1 ${P(a + d)}Z" fill="${hair}"/>` + extra +
  `<circle cx="${x}" cy="${y}" r="${r}" fill="none" ${S(5)}/>` +
  (eye ? `<circle cx="${eye[0]}" cy="${eye[1]}" r="2.6" fill="${K}"/>` : '');
};
const rays = (cx, cy, n, col, r = 260, a0 = 0) => {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = a0 + i * Math.PI * 2 / n, b = a + Math.PI / n;
    d += `M${cx} ${cy}L${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}L${(cx + Math.cos(b) * r).toFixed(1)} ${(cy + Math.sin(b) * r).toFixed(1)}Z`;
  }
  return `<path d="${d}" fill="${col}"/>`;
};
const burst = (x, y, r, n, fill, rot = 0) => {
  let d = '';
  for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n, rr = i % 2 ? r * .5 : r; d += (i ? 'L' : 'M') + (x + Math.cos(a) * rr).toFixed(1) + ' ' + (y + Math.sin(a) * rr).toFixed(1); }
  return `<path d="${d}Z" fill="${fill}" ${S(4)}/>`;
};
const puff = (x, y, s, c) => `<g fill="${c}" ${S(4)}><circle cx="${x}" cy="${y}" r="${s}"/><circle cx="${x + s * .9}" cy="${y - s * .3}" r="${s * .75}"/><circle cx="${x + s * .5}" cy="${y + s * .45}" r="${s * .7}"/></g>` +
  `<g fill="${c}"><circle cx="${x}" cy="${y}" r="${s - 2.5}"/><circle cx="${x + s * .9}" cy="${y - s * .3}" r="${s * .75 - 2.5}"/><circle cx="${x + s * .5}" cy="${y + s * .45}" r="${s * .7 - 2.5}"/></g>`;
const speed = (lines, col = '#ffffff', w = 4) => lines.map(([x1, y1, x2, y2]) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${col}" stroke-width="${w}" stroke-linecap="round" opacity=".85"/>`).join('');

// ---------- Ballon de foot ----------
const soccer = (x, y, r, id) => {
  const pent = (cx, cy, s, rot = -90) => {
    let d = ''; for (let i = 0; i < 5; i++) { const a = (rot + i * 72) * Math.PI / 180; d += (i ? 'L' : 'M') + (cx + Math.cos(a) * s).toFixed(1) + ' ' + (cy + Math.sin(a) * s).toFixed(1); }
    return `<path d="${d}Z" fill="${K}"/>`;
  };
  let spokes = '', outer = '';
  for (let i = 0; i < 5; i++) {
    const a = (-90 + i * 72) * Math.PI / 180;
    spokes += `<path d="M${x + Math.cos(a) * r * .38} ${y + Math.sin(a) * r * .38}L${x + Math.cos(a) * r * .78} ${y + Math.sin(a) * r * .78}" ${S(3.5)}/>`;
    outer += pent(x + Math.cos(a) * r * 1.02, y + Math.sin(a) * r * 1.02, r * .3, -90 + i * 72 + 180);
  }
  return `<clipPath id="${id}"><circle cx="${x}" cy="${y}" r="${r}"/></clipPath>` +
    `<circle cx="${x}" cy="${y}" r="${r}" fill="#ffffff"/>` +
    `<g clip-path="url(#${id})">${pent(x, y, r * .38)}${spokes}${outer}<path d="M${x - r} ${y + r * .2}A${r} ${r} 0 0 0 ${x + r * .9} ${y + r * .5}L${x + r} ${y + r}L${x - r} ${y + r}Z" fill="${K}" opacity=".08"/></g>` +
    `<circle cx="${x - r * .4}" cy="${y - r * .45}" r="${r * .14}" fill="#ffffff"/>` +
    `<circle cx="${x}" cy="${y}" r="${r}" fill="none" ${S(5)}/>`;
};

// ---------- Voiture (Crash It) : origine = milieu entre les roues, au sol ----------
const car = (x, y, rot, col, dark, flip = 1) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${flip} 1)">
  <path d="M-36 -10 Q-38 -24 -24 -25 L-4 -25 Q0 -40 14 -38 Q20 -37 20 -25 L30 -24 Q40 -22 39 -10 Q38 -3 30 -3 L-30 -3 Q-36 -3 -36 -10Z" fill="${col}" ${S(5)}/>
  <path d="M-30 -16 L32 -16" stroke="#ffd23f" stroke-width="4" stroke-linecap="round"/>
  <path d="M-30 -16 L32 -16" stroke="${dark}" stroke-width="1.5" stroke-linecap="round" opacity=".0"/>
  <circle cx="8" cy="-33" r="9" fill="${col}" ${S(4.5)}/>
  <path d="M10 -37 q6 1 7 6" stroke="#ffffff" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  <rect x="34" y="-20" width="7" height="5" rx="2" fill="#fff6b0" ${S(2.5)}/>
  <circle cx="-21" cy="0" r="11" fill="#2c313b" ${S(5)}/><circle cx="-21" cy="0" r="4.5" fill="${col}"/>
  <circle cx="23" cy="0" r="11" fill="#2c313b" ${S(5)}/><circle cx="23" cy="0" r="4.5" fill="${col}"/>
</g>`;

export const ART = {
  // ===================== BALLGAMES =====================
  ballgames: `<svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice">
    <rect width="200" height="200" fill="#5fc93f"/>
    ${rays(150, 52, 14, '#6dd64c', 300, .1)}
    <circle cx="150" cy="52" r="70" fill="#7fe05a" opacity=".55"/>
    <path d="M0 150 H200 V200 H0Z" fill="#4fb535"/>
    <path d="M0 150 h25 v50 h-25z M50 150 h25 v50 h-25z M100 150 h25 v50 h-25z M150 150 h25 v50 h-25z" fill="#47a82f"/>
    <path d="M0 150 H200" stroke="#3a9426" stroke-width="5"/>
    <!-- but -->
    <g>
      <path d="M-4 66 H26 L34 76 V150 H-4" fill="#ffffff" opacity=".35"/>
      <path d="M2 72 V150 M10 72 V150 M18 72 V150 M26 74 V150 M-4 84 H33 M-4 96 H33 M-4 108 H33 M-4 120 H33 M-4 132 H33 M-4 144 H33" stroke="#ffffff" stroke-width="2.5" opacity=".9"/>
      <path d="M-6 66 H26 L34 76 V152" fill="none" stroke="${K}" stroke-width="11" stroke-linejoin="round"/>
      <path d="M-6 66 H26 L34 76 V152" fill="none" stroke="${RED}" stroke-width="5" stroke-linejoin="round"/>
    </g>
    <g transform="translate(0 8)">
    <!-- traînée du ballon + impact -->
    ${speed([[174, 18, 192, 8], [182, 36, 198, 30], [180, 74, 197, 80]], '#ffffff', 5)}
    ${soccer(148, 50, 30, 'bgball')}
    ${burst(121, 72, 11, 6, '#ffd23f', .3)}
    ${speed([[108, 52, 102, 42], [118, 90, 116, 102], [132, 88, 140, 98]], K, 4)}
    <!-- joueur rouge en retourné -->
    <g>
      ${leg([96, 96], [104, 104], [100, 128], RED)}
      ${limb([[66, 112], [56, 92], [46, 82]], 9, SKIN)}
      ${limb([[94, 95], [64, 112]], 24, RED)}
      <path d="M70 104 L76 116" stroke="${RED_D}" stroke-width="6" stroke-linecap="round"/>
      ${leg([96, 94], [112, 80], [127, 66], RED)}
      ${head(48, 121, 14, 243, [53, 117])}
      ${limb([[68, 114], [80, 126], [92, 128]], 9, SKIN)}
    </g>
    <!-- joueur bleu qui saute -->
    <g>
      ${limb([[190, 120], [198, 104]], 9, SKIN)}
      ${limb([[180, 152], [186, 124]], 24, BLUE)}
      ${head(186, 108, 13, -8, [178, 107])}
      ${limb([[180, 128], [168, 112], [164, 96]], 9, SKIN)}
    </g>
    </g>
  </svg>`,

  // ===================== CRASH IT =====================
  crashit: `<svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice">
    <defs><linearGradient id="ciSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb9ae"/><stop offset="1" stop-color="#ffe0d2"/></linearGradient></defs>
    <rect width="200" height="200" fill="url(#ciSky)"/>
    <circle cx="44" cy="44" r="22" fill="#fff1dc"/><circle cx="44" cy="44" r="32" fill="#fff1dc" opacity=".35"/>
    <g fill="#eaa9b5">
      <rect x="-4" y="64" width="34" height="110"/><rect x="58" y="40" width="30" height="130"/><rect x="118" y="58" width="40" height="120"/><rect x="170" y="30" width="34" height="140"/>
      <rect x="66" y="28" width="14" height="14"/><rect x="72" y="16" width="3" height="14"/>
    </g>
    <g fill="#d993a8">
      <rect x="20" y="88" width="44" height="90"/><rect x="92" y="76" width="32" height="100"/><rect x="150" y="96" width="30" height="80"/>
    </g>
    <g fill="#f3c2c8"><rect x="4" y="74" width="7" height="7"/><rect x="16" y="74" width="7" height="7"/><rect x="4" y="88" width="7" height="7"/><rect x="64" y="50" width="7" height="7"/><rect x="76" y="50" width="7" height="7"/><rect x="64" y="64" width="7" height="7"/><rect x="176" y="42" width="8" height="8"/><rect x="190" y="42" width="8" height="8"/><rect x="176" y="58" width="8" height="8"/><rect x="126" y="70" width="8" height="8"/><rect x="140" y="70" width="8" height="8"/></g>
    <g fill="#e6a9b8"><rect x="28" y="98" width="8" height="8"/><rect x="44" y="98" width="8" height="8"/><rect x="98" y="88" width="7" height="7"/><rect x="110" y="88" width="7" height="7"/><rect x="156" y="106" width="7" height="7"/></g>
    <!-- arène -->
    <path d="M-10 128 Q30 104 70 118 Q110 132 150 112 Q180 98 214 108 V214 H-10Z" fill="#3d4350" ${S(5)}/>
    <g stroke="#33383f" stroke-width="9" stroke-linecap="round"><path d="M22 140 v14"/><path d="M58 150 v20"/><path d="M98 146 v12"/><path d="M134 136 v22"/><path d="M172 128 v14"/><path d="M40 176 v14"/><path d="M118 172 v18"/><path d="M160 166 v14"/></g>
    <!-- fumée -->
    ${puff(14, 102, 7, '#e9e2ea')}${puff(-2, 92, 5, '#e9e2ea')}
    ${puff(178, 46, 6, '#e9e2ea')}${puff(192, 36, 4.5, '#e9e2ea')}
    <!-- voitures -->
    ${car(68, 115, 8, BLUE, BLUE_D)}
    ${burst(110, 82, 18, 7, '#ffd23f', .2)}${burst(110, 82, 8, 5, '#ffffff', .5)}
    ${car(138, 66, -32, RED, RED_D, -1)}
    ${speed([[166, 92, 182, 98], [162, 104, 176, 112]], '#ffffff', 4)}
  </svg>`,

  // ===================== STAMPEDE (à venir) =====================
  stampede: `<svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice">
    <defs><linearGradient id="stSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd59a"/><stop offset="1" stop-color="#fff1cf"/></linearGradient></defs>
    <rect width="200" height="200" fill="url(#stSky)"/>
    <circle cx="150" cy="40" r="22" fill="#fff8e4"/>
    <path d="M-6 120 V70 L6 62 H40 L48 72 V120Z M120 120 V54 L128 46 H172 L182 58 V120Z" fill="#f2c08a"/>
    <path d="M-6 86 H48 M120 74 H182 M120 92 H182" stroke="#e8ad74" stroke-width="5"/>
    <path d="M-10 128 Q50 112 110 124 T210 118 V210 H-10Z" fill="#f0b25e"/>
    <path d="M-10 150 H210 V210 H-10Z" fill="#e8a24a"/>
    <path d="M-10 150 H210" stroke="#c9822f" stroke-width="4"/>
    <!-- cactus -->
    <g transform="translate(26 126)">${limb([[0, 0], [0, -34]], 9, '#6fae5c', 5)}${limb([[0, -14], [-10, -14], [-10, -24]], 6, '#6fae5c', 5)}${limb([[0, -20], [9, -20], [9, -30]], 6, '#6fae5c', 5)}</g>
    <!-- poussière -->
    ${puff(176, 128, 12, '#f6dcb0')}${puff(192, 112, 9, '#f6dcb0')}${puff(158, 138, 8, '#f6dcb0')}
    <!-- bison -->
    <g>
      ${limb([[120, 118], [116, 136]], 9, '#5a3020', 5)}${limb([[168, 116], [174, 134]], 9, '#5a3020', 5)}
      <path d="M100 96 Q104 62 140 60 Q178 58 184 92 Q188 118 160 122 L118 122 Q98 120 100 96Z" fill="#9a5a34" ${S(5)}/>
      <path d="M150 64 Q170 66 178 84" stroke="#b8784a" stroke-width="6" fill="none" stroke-linecap="round"/>
      ${limb([[132, 120], [128, 140]], 9, '#5a3020', 5)}${limb([[156, 120], [160, 140]], 9, '#5a3020', 5)}
      <path d="M84 76 Q86 50 112 50 Q132 52 134 76 L130 112 Q112 124 96 116 Q82 104 84 76Z" fill="#5a3020" ${S(5)}/>
      <path d="M92 58 l-4 -6 l8 2 l2 -8 l6 6 l4 -6 l4 7" fill="#5a3020" ${S(4)}/>
      <!-- tête -->
      <path d="M66 88 Q64 72 80 70 Q98 70 100 88 L98 104 Q94 116 80 116 Q66 114 66 100Z" fill="#8a4a2a" ${S(5)}/>
      <ellipse cx="74" cy="106" rx="11" ry="8" fill="#c98a6a" ${S(4)}/>
      <circle cx="70" cy="105" r="1.8" fill="${K}"/><circle cx="78" cy="105" r="1.8" fill="${K}"/>
      <path d="M86 74 Q100 58 94 44 Q108 58 98 80Z" fill="#fff3d6" ${S(4)}/>
      <path d="M68 76 Q50 66 54 50 Q42 64 62 84Z" fill="#fff3d6" ${S(4)}/>
      <circle cx="84" cy="88" r="4.5" fill="#ffffff" ${S(2.5)}/><circle cx="83" cy="88.5" r="2" fill="${K}"/>
      <path d="M78 81 L90 85" ${S(4)}/>
      <path d="M58 110 q-4 3 -2 7 M60 98 q-6 -1 -8 3" stroke="#ffffff" stroke-width="3" fill="none" stroke-linecap="round"/>
    </g>
    <!-- cowboy rouge qui fuit (regarde en arrière) -->
    <g>
      ${limb([[32, 90], [44, 98], [52, 92]], 8, SKIN)}
      ${leg([36, 110], [46, 118], [56, 128], RED, 9)}
      ${limb([[36, 110], [28, 88]], 20, RED)}
      <path d="M26 98 L38 96" stroke="${RED_D}" stroke-width="5" stroke-linecap="round"/>
      ${leg([34, 110], [22, 118], [12, 132], RED, 9)}
      ${head(26, 72, 13, -14, [32, 71], '#5a3a26')}
      <ellipse cx="31" cy="79" rx="2.6" ry="3.2" fill="${K}"/>
      <path d="M10 64 Q26 60 42 62" fill="none" stroke="${K}" stroke-width="10" stroke-linecap="round"/>
      <path d="M10 64 Q26 60 42 62" fill="none" stroke="#a8683a" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M16 63 Q16 48 26 48 Q36 48 36 62Z" fill="#a8683a" ${S(4.5)}/>
      <path d="M17 58 Q26 60 35 57" stroke="${RED}" stroke-width="3.5" fill="none"/>
      ${limb([[28, 90], [16, 98], [8, 90]], 8, SKIN)}
      <path d="M44 66 q-3 5 0 7 q3 -2 0 -7Z M48 78 q-2.5 4 0 6 q2.5 -2 0 -6Z" fill="#9fe0ff" ${S(2.5)}/>
    </g>
  </svg>`,

  // ===================== WRESTLE (à venir) =====================
  wrestle: `<svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice">
    <rect width="200" height="200" fill="#1f6fd0"/>
    ${rays(100, -20, 16, '#2a7fe0', 320, .2)}
    <path d="M60 -10 L140 -10 L196 150 L4 150Z" fill="#ffffff" opacity=".1"/>
    <path d="M-10 150 H210 V210 H-10Z" fill="#1a4f9a"/>
    <path d="M-10 150 H210" stroke="#14407e" stroke-width="5"/>
    <!-- cordes du ring -->
    <rect x="6" y="70" width="12" height="84" rx="4" fill="#d8dce8" ${S(4)}/><rect x="182" y="70" width="12" height="84" rx="4" fill="#d8dce8" ${S(4)}/>
    ${limb([[12, 82], [188, 82]], 4, '#ff5a4f', 4)}${limb([[12, 104], [188, 104]], 4, '#ffffff', 4)}${limb([[12, 126], [188, 126]], 4, '#22b3f5', 4)}
    <!-- lutteur bleu (soulevé, tête en bas) -->
    <g>
      ${leg([120, 66], [134, 46], [152, 34], BLUE, 10)}
      ${leg([120, 66], [110, 44], [118, 24], BLUE, 10)}
      ${limb([[118, 68], [104, 98]], 26, BLUE)}
      ${head(100, 116, 15, 170, null, BLUE_D, `<path d="M92 118 L104 120" stroke="${BLUE}" stroke-width="5" stroke-linecap="round"/><ellipse cx="104" cy="111" rx="6" ry="4.5" fill="#ffffff"/><circle cx="105" cy="111" r="2.4" fill="${K}"/><path d="M96 124 q4 3 9 1" stroke="${K}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`, 125)}
      ${limb([[108, 96], [124, 112], [132, 126]], 9, SKIN)}
    </g>
    <!-- lutteur rouge (qui soulève) -->
    <g>
      ${leg([66, 116], [54, 130], [50, 148], RED, 11)}
      ${leg([66, 116], [82, 130], [88, 148], RED, 11)}
      ${limb([[66, 114], [72, 84]], 28, RED)}
      <path d="M58 106 H76" stroke="${RED_D}" stroke-width="6" stroke-linecap="round"/>
      ${limb([[64, 84], [84, 76], [108, 72]], 10, SKIN)}
      ${head(70, 62, 16, -6, [80, 62])}
      <path d="M54 58 Q70 50 86 58" stroke="#ffffff" stroke-width="5" fill="none" stroke-linecap="round"/>
      <path d="M54 58 Q70 50 86 58" stroke="${RED}" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      <path d="M78 72 q4 2 8 0" ${S(3)} fill="none"/>
      ${limb([[76, 92], [96, 92], [112, 82]], 10, SKIN)}
    </g>
    ${burst(150, 92, 10, 5, '#ffd23f', .4)}
    <path d="M48 44 q-4 6 0 9 q4 -3 0 -9Z M40 60 q-3 4 0 6 q3 -2 0 -6Z" fill="#9fe0ff" ${S(2.5)}/>
  </svg>`,
};

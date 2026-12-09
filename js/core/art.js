// Illustrations originales des cartes du menu (SVG, viewBox 200x200).
const K = '#1b1b2f', S = 'stroke="#1b1b2f" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"';
export const ART = {
  ballgames: `<svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice">
    <rect width="200" height="200" fill="#6fd64a"/>
    <path d="M-10 0 L60 0 L-10 120Z" fill="#7fe05a"/><path d="M120 0 L210 0 L210 90Z" fill="#7fe05a"/>
    <circle cx="150" cy="58" r="44" fill="#fff" ${S}/>
    <path d="M150 34 l18 13 -7 21 h-22 l-7 -21z" fill="${K}"/>
    <path d="M150 14 v20 M168 47 l20 -8 M161 68 l12 18 M139 68 l-12 18 M132 47 l-20 -8" ${S}/>
    <g transform="rotate(-28 80 120)">
      <rect x="40" y="104" width="70" height="30" rx="12" fill="#ff5a4f" ${S}/>
      <rect x="104" y="104" width="44" height="13" rx="6" fill="#ffe2bf" ${S}/>
      <rect x="104" y="121" width="44" height="13" rx="6" fill="#ffe2bf" ${S}/>
      <rect x="144" y="100" width="14" height="20" rx="5" fill="${K}"/>
      <rect x="144" y="117" width="14" height="20" rx="5" fill="${K}"/>
      <rect x="54" y="80" width="13" height="38" rx="6" fill="#ffe2bf" ${S}/>
      <rect x="78" y="124" width="13" height="38" rx="6" fill="#ffe2bf" ${S}/>
      <circle cx="28" cy="119" r="20" fill="#ffe2bf" ${S}/>
      <path d="M10 112 q8 -22 30 -12 l-4 10z" fill="${K}"/>
      <circle cx="24" cy="124" r="3" fill="${K}"/>
    </g>
    <path d="M118 98 l10 -14 M128 108 l16 -6 M110 92 l2 -16" ${S}/>
  </svg>`,
  crashit: `<svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice">
    <rect width="200" height="200" fill="#ffc4b8"/>
    <g fill="#d99aa8"><rect x="8" y="40" width="40" height="120"/><rect x="58" y="70" width="34" height="100"/><rect x="128" y="30" width="50" height="140"/></g>
    <g fill="#ffd7cc" opacity=".7"><rect x="16" y="52" width="8" height="8"/><rect x="30" y="52" width="8" height="8"/><rect x="16" y="68" width="8" height="8"/><rect x="138" y="44" width="10" height="8"/><rect x="156" y="44" width="10" height="8"/><rect x="138" y="62" width="10" height="8"/></g>
    <path d="M-10 150 Q50 110 100 140 T210 120 V210 H-10Z" fill="#3d4350" ${S}/>
    <path d="M20 170 h30 M120 180 h40" stroke="#2c313b" stroke-width="10" stroke-linecap="round"/>
    <g transform="rotate(-18 60 118)">
      <path d="M26 112 h70 q6 0 6 8 v6 h-82 v-6 q0 -8 6 -8z" fill="#ff5a4f" ${S}/>
      <path d="M50 112 q4 -16 18 -16" fill="none" ${S}/>
      <circle cx="58" cy="100" r="10" fill="#ff5a4f" ${S}/>
      <circle cx="38" cy="128" r="11" fill="#2c313b" ${S}/><circle cx="38" cy="128" r="4" fill="#ff5a4f"/>
      <circle cx="86" cy="128" r="11" fill="#2c313b" ${S}/><circle cx="86" cy="128" r="4" fill="#ff5a4f"/>
    </g>
    <g transform="rotate(14 140 78) translate(0 -14)">
      <path d="M104 80 h70 q6 0 6 8 v6 h-82 v-6 q0 -8 6 -8z" fill="#2fb8ff" ${S}/>
      <circle cx="146" cy="68" r="10" fill="#2fb8ff" ${S}/>
      <circle cx="116" cy="96" r="11" fill="#2c313b" ${S}/><circle cx="116" cy="96" r="4" fill="#2fb8ff"/>
      <circle cx="164" cy="96" r="11" fill="#2c313b" ${S}/><circle cx="164" cy="96" r="4" fill="#2fb8ff"/>
    </g>
    <path d="M92 70 l10 -10 M100 84 l14 -2 M84 62 l-2 -14" ${S}/>
  </svg>`,
};

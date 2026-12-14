/**
 * Sign-in panel art: a man at a whiteboard planning his month (budget donut, checklist, rising bars, sticky notes).
 * Hand-drawn SVG in the plum & coral palette, so it stays sharp and needs no image download.
 * Drawn for the plum `.brand-surface` panel: the background is transparent.
 */
export function AuthIllustration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 440" className={className} role="img" aria-label="A man planning his monthly budget on a whiteboard">
      <circle cx="200" cy="178" r="168" fill="#F9B296" opacity="0.08"/>
      <ellipse cx="270" cy="404" rx="230" ry="14" fill="#000" opacity="0.18"/>
      <path d="M92 262 L70 400 M300 262 L322 400" stroke="#E8896A" strokeWidth="7" strokeLinecap="round"/>
      <rect x="34" y="34" width="318" height="232" rx="14" fill="#FFFCFA" stroke="#F9B296" strokeWidth="7"/>
      <rect x="150" y="264" width="90" height="8" rx="3" fill="#E8896A"/>
      <rect x="160" y="258" width="22" height="6" rx="2" fill="#13965F"/><rect x="188" y="258" width="22" height="6" rx="2" fill="#8A2F78"/>
      <text x="58" y="72" fontFamily="'Manrope Variable', Manrope, sans-serif" fontSize="17" fontWeight="800" fill="#2B1426">December plan</text>
      <path d="M58 80 q30 -4 60 0 t60 0" fill="none" stroke="#E2683F" strokeWidth="2.5" strokeLinecap="round"/>
      <g transform="rotate(-90 112 160)">
      <circle cx="112" cy="160" r="44" fill="none" stroke="#E2683F" strokeWidth="20" strokeDasharray="152 125"/>
      <circle cx="112" cy="160" r="44" fill="none" stroke="#2C78D8" strokeWidth="20" strokeDasharray="70 207" strokeDashoffset="-154"/>
      <circle cx="112" cy="160" r="44" fill="none" stroke="#2F9466" strokeWidth="20" strokeDasharray="33 244" strokeDashoffset="-226"/>
      <circle cx="112" cy="160" r="44" fill="none" stroke="#D9C3D3" strokeWidth="20" strokeDasharray="16 261" strokeDashoffset="-261"/>
      </g>
      <text x="112" y="157" textAnchor="middle" fontFamily="'Manrope Variable', Manrope, sans-serif" fontSize="9" fill="#7B6573">Salary</text>
      <text x="112" y="171" textAnchor="middle" fontFamily="'Manrope Variable', Manrope, sans-serif" fontSize="13" fontWeight="800" fill="#2B1426">₹42.5K</text>
      <g fontFamily="'Manrope Variable', Manrope, sans-serif" fontSize="12" fill="#2B1426">
      <rect x="186" y="104" width="13" height="13" rx="3" fill="none" stroke="#5E1F50" strokeWidth="2"/><path d="M189 110 l3 3 l6 -7" fill="none" stroke="#13965F" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
      <text x="207" y="115">Rent  ₹9,000</text>
      <rect x="186" y="128" width="13" height="13" rx="3" fill="none" stroke="#5E1F50" strokeWidth="2"/><path d="M189 134 l3 3 l6 -7" fill="none" stroke="#13965F" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
      <text x="207" y="139">Savings  ₹11,000</text>
      <rect x="186" y="152" width="13" height="13" rx="3" fill="none" stroke="#5E1F50" strokeWidth="2"/>
      <text x="207" y="163">Food  ₹6,000</text>
      </g>
      <g>
      <rect x="190" y="214" width="14" height="22" rx="3" fill="#F9B296"/>
      <rect x="210" y="204" width="14" height="32" rx="3" fill="#F7A183"/>
      <rect x="230" y="194" width="14" height="42" rx="3" fill="#E8744A"/>
      <rect x="250" y="182" width="14" height="54" rx="3" fill="#13965F"/>
      <path d="M186 206 C 210 196, 236 186, 270 168" fill="none" stroke="#5E1F50" strokeWidth="2.5" strokeLinecap="round"/>
      <path d="M262 166 L271 167 L267 176" fill="none" stroke="#5E1F50" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
      </g>
      <g transform="rotate(6 312 82)"><rect x="286" y="56" width="50" height="50" rx="3" fill="#FDE8DE"/><rect x="286" y="56" width="50" height="9" fill="#F9B296"/><text x="311" y="92" textAnchor="middle" fontFamily="'Manrope Variable', Manrope, sans-serif" fontSize="20" fontWeight="800" fill="#B4472A">₹</text></g>
      <g transform="rotate(-5 310 210)"><rect x="288" y="186" width="44" height="44" rx="3" fill="#E7F1E9"/><rect x="288" y="186" width="44" height="8" fill="#A7C9A8"/><path d="M298 214 l7 7 l14 -16" fill="none" stroke="#13965F" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></g>
      <g>
      <path d="M412 282 L408 392" stroke="#2E2A4F" strokeWidth="20" strokeLinecap="round"/>
      <path d="M432 282 L440 392" stroke="#26223F" strokeWidth="20" strokeLinecap="round"/>
      <path d="M392 398 q0 -10 14 -10 h10 v10 z" fill="#1E1520"/>
      <path d="M426 398 q0 -10 14 -10 h10 v10 z" fill="#1E1520"/>
      <path d="M448 192 L458 252" stroke="#E8744A" strokeWidth="17" strokeLinecap="round"/>
      <path d="M458 252 L452 288" stroke="#A86B45" strokeWidth="12" strokeLinecap="round"/>
      <rect x="440" y="276" width="30" height="38" rx="3" transform="rotate(-8 455 295)" fill="#8A2F78"/>
      <rect x="444" y="280" width="22" height="30" rx="2" transform="rotate(-8 455 295)" fill="#FCD3C2"/>
      <path d="M396 178 Q422 166 452 178 L446 288 Q422 296 400 288 Z" fill="#F7A183"/>
      <path d="M422 176 L422 286" stroke="#E8896A" strokeWidth="2"/>
      <rect x="399" y="280" width="48" height="8" rx="2" fill="#2B1426"/>
      <rect x="414" y="152" width="16" height="22" rx="6" fill="#A86B45"/>
      <path d="M410 174 L422 186 L434 174" fill="none" stroke="#FFFCFA" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round"/>
      <ellipse cx="420" cy="128" rx="23" ry="26" fill="#B97A50"/>
      <path d="M397 124 Q395 98 420 98 Q446 98 444 124 Q440 112 430 110 Q420 116 404 114 Q399 118 397 124 Z" fill="#2A1A14"/>
      <path d="M438 112 Q446 120 443 134" stroke="#2A1A14" strokeWidth="6" fill="none" strokeLinecap="round"/>
      <ellipse cx="441" cy="130" rx="4" ry="6" fill="#A86B45"/>
      <circle cx="407" cy="127" r="2.2" fill="#2A1A14"/>
      <path d="M398 133 q-3 3 1 5" fill="none" stroke="#8E5A37" strokeWidth="2" strokeLinecap="round"/>
      <path d="M403 142 q5 3 9 0" fill="none" stroke="#6B3A22" strokeWidth="2" strokeLinecap="round"/>
      <path d="M402 120 q5 -3 10 0" fill="none" stroke="#2A1A14" strokeWidth="2" strokeLinecap="round"/>
      <path d="M400 190 L372 176" stroke="#F7A183" strokeWidth="17" strokeLinecap="round"/>
      <path d="M372 176 L350 150" stroke="#B97A50" strokeWidth="12" strokeLinecap="round"/>
      <circle cx="348" cy="147" r="8" fill="#B97A50"/>
      <rect x="333" y="136" width="20" height="6" rx="2" transform="rotate(35 343 139)" fill="#13965F"/>
      </g>
    </svg>
  );
}

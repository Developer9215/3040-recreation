// 반응속도 폰 화면의 칼집에 든 칼 (docs/specs/reaction-slash.md "폰 칼집 버튼").
// state: sheathed(기다림, 칼자루가 떨림) | ready(신호, 칼자루가 번쩍임) | drawn(칼집이 벗겨지며 칼날이 드러남) | dropped(부정출발, 칼이 떨어짐)
// 그림일 뿐 누르는 영역이 아니다(누르는 곳은 감싸는 화면 영역 전체).

const GOLD = '#d4a017';

/** 칼자루를 감은 끈 사이로 보이는 마름모 무늬 */
function HiltWrap() {
  return Array.from({ length: 6 }, (_, i) => {
    const x = 24 + i * 10.5;
    return <path key={i} d={`M${x},35 L${x + 5},30 L${x + 10},35 L${x + 5},40 Z`} fill="#f5f5f4" />;
  });
}

export default function Katana({ state = 'sheathed', className = '' }) {
  return (
    <svg viewBox="0 0 320 70" className={`overflow-visible ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id="kt-blade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f8fafc" />
          <stop offset="0.55" stopColor="#cbd5e1" />
          <stop offset="1" stopColor="#94a3b8" />
        </linearGradient>
        <linearGradient id="kt-saya" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#475569" />
          <stop offset="0.35" stopColor="#0f172a" />
          <stop offset="1" stopColor="#020617" />
        </linearGradient>
      </defs>
      <g className={`kt-root kt-${state}`}>
        {/* 칼 (칼날은 칼집 뒤에 숨어 있다) */}
        <g className="kt-sword">
          <path d="M100,30 L292,25.5 Q305,25.5 309,31 L292,38 L100,40 Z" fill="url(#kt-blade)" stroke="#64748b" strokeWidth="0.8" />
          <path d="M104,37 Q140,35 170,37 T240,35 T300,33" fill="none" stroke="#fff" strokeWidth="1.2" opacity="0.8" />
          <rect x="96" y="28" width="7" height="14" rx="1" fill={GOLD} />
          <ellipse cx="93" cy="35" rx="5.5" ry="17" fill="#1c1917" stroke={GOLD} strokeWidth="2.5" />
          <g className="kt-hilt">
            <rect x="18" y="27" width="70" height="16" rx="6" fill="#111827" />
            <HiltWrap />
            <rect x="12" y="27.5" width="8" height="15" rx="3" fill={GOLD} />
          </g>
        </g>
        {/* 칼집 */}
        <g className="kt-saya">
          <path d="M102,26 L296,24 Q311,24 311,34 Q311,44 296,44 L102,44 Z" fill="url(#kt-saya)" stroke="#000" strokeWidth="1" />
          <rect x="102" y="25.5" width="7" height="19" fill={GOLD} />
          <path d="M296,24 Q311,24 311,34 Q311,44 296,44 L293,44 L293,24 Z" fill={GOLD} />
          {/* 매듭 끈 */}
          <rect x="132" y="25" width="10" height="20" rx="2" fill="#b91c1c" />
          <path d="M137,45 Q130,58 122,62 M137,45 Q146,57 156,60" fill="none" stroke="#b91c1c" strokeWidth="3" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}

// 풍선 버티기 그림 (docs/specs/balloon.md): 풍선, 풍선을 손으로 잡은 졸라맨.
// 졸라맨 몸 좌표(Avatar.jsx)에 그대로 겹쳐 그린다. 줄을 잡은 손 = BALLOON_HAND.
import { BALLOON_HAND, StickBody } from './Avatar.jsx';

export const BALLOON_MAX_R = 42; // 풍선 최대 반지름 (몸 좌표)
export const BALLOON_MIN_R = 12;
const STRING = 34; // 손에서 매듭까지 줄 길이
const RY = 1.18; // 풍선 세로/가로
const COLORS = ['#ef4444', '#f59e0b', '#3b82f6', '#22c55e', '#ec4899', '#a855f7', '#f97316', '#06b6d4'];
export const NPC_COLOR = '#facc15';

/**
 * 점수에 맞는 풍선 반지름. 처음에 빨리 커지고 나중에 천천히 커지게(제곱근) 해서, 보통 점수대에서도 크기 차이가 잘 보이게 한다.
 * CSS의 bl-grow 애니메이션(index.css)도 같은 곡선이다.
 */
export const radiusOf = (score, max) => BALLOON_MIN_R + (BALLOON_MAX_R - BALLOON_MIN_R) * Math.sqrt(Math.min(1, Math.max(0, score) / max));

const hashOf = (text) => {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return h;
};
/** 사람마다 정해진 풍선 색 */
export const balloonColor = (person) => COLORS[hashOf(`${person?.name ?? ''}|${person?.team ?? ''}`) % COLORS.length];

const [HX, HY] = BALLOON_HAND;
const KNOT_Y = HY - STRING;
// 졸라맨 그림 영역(-15 -16 130 196)에 가장 큰 풍선이 들어갈 만큼 위·오른쪽을 더한다
const TOP = Math.floor(KNOT_Y - BALLOON_MAX_R * RY * 2 - 6);
const VIEW = { x: -15, y: TOP, w: Math.ceil(HX + BALLOON_MAX_R + 4) + 15, h: 180 - TOP };
export const RIDER_RATIO = VIEW.h / VIEW.w; // 세로/가로
export const RIDER_KNOT = { x: (HX - VIEW.x) / VIEW.w, y: (KNOT_Y - VIEW.y) / VIEW.h }; // 그림 안 매듭 위치 (0~1)

/** 풍선 (몸 좌표, 매듭이 (x, knotY)) */
export function BalloonShape({ x = HX, knotY = KNOT_Y, r, color, popped = false }) {
  const ry = r * RY;
  const cy = knotY - ry;
  if (popped) {
    // 터진 조각: 매듭 근처에서 사방으로 흩어진다
    return (
      <g className="bl-pop" style={{ transformOrigin: `${x}px ${cy}px` }}>
        {Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * Math.PI * 2;
          const d = r * 0.9;
          return <path key={i} d={`M${x + Math.cos(a) * d},${cy + Math.sin(a) * d} l${6 * Math.cos(a + 1)},${6 * Math.sin(a + 1)} l${8 * Math.cos(a)},${8 * Math.sin(a)} Z`} fill={color} />;
        })}
        <circle cx={x} cy={cy} r={r * 0.5} fill="none" stroke="#fff" strokeWidth="3" opacity="0.8" />
      </g>
    );
  }
  return (
    <g>
      <ellipse cx={x} cy={cy} rx={r} ry={ry} fill={color} stroke="#0f172a" strokeOpacity="0.25" strokeWidth="1.5" />
      <ellipse cx={x - r * 0.35} cy={cy - ry * 0.4} rx={r * 0.22} ry={ry * 0.28} fill="#fff" opacity="0.45" transform={`rotate(-25 ${x - r * 0.35} ${cy - ry * 0.4})`} />
      <path d={`M${x},${knotY - 1} l-4,6 l8,0 Z`} fill={color} stroke="#0f172a" strokeOpacity="0.25" strokeWidth="1" />
    </g>
  );
}

/**
 * 풍선을 손으로 잡은 졸라맨.
 * r: 풍선 반지름(BALLOON_MIN_R~BALLOON_MAX_R), pose: hold(땅) | hang(매달림) | fall(터져서 쓰러짐)
 * sway: 매듭을 축으로 좌우 흔들림, size: 가로 px
 * grow: { duration, delay } (초) 풍선이 BALLOON_MIN_R에서 r까지 CSS로 부푼다 (delay가 음수면 그만큼 이미 부푼 상태부터)
 */
export function BalloonRider({ person, theme, r = BALLOON_MIN_R, color, pose = 'hold', sway = false, grow, size = 100, className = '', style }) {
  const popped = pose === 'fall';
  const c = color ?? balloonColor(person);
  // 사람마다 흔들리는 박자를 다르게 (2.6~3.6초, 시작 위치도 다르게)
  const h = hashOf(person?.name ?? '');
  const swayStyle = sway
    ? { transformOrigin: `${HX}px ${KNOT_Y}px`, animationDuration: `${2.6 + (h % 10) / 10}s`, animationDelay: `${-((h >>> 4) % 30) / 10}s` }
    : undefined;
  return (
    <svg viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} width={size} height={size * RIDER_RATIO} className={`overflow-visible ${className}`} style={style} aria-hidden="true">
      {grow && !popped ? (
        <g
          className="bl-grow"
          style={{ transformOrigin: `${HX}px ${KNOT_Y}px`, '--bl-min': BALLOON_MIN_R / r, animationDuration: `${grow.duration}s`, animationDelay: `${grow.delay}s` }}
        >
          <BalloonShape r={r} color={c} />
        </g>
      ) : (
        <BalloonShape r={r} color={c} popped={popped} />
      )}
      <g className={sway ? 'bl-sway' : ''} style={swayStyle}>
        {!popped && <line x1={HX} y1={HY} x2={HX} y2={KNOT_Y} stroke="#e2e8f0" strokeWidth="1.5" />}
        <StickBody person={person} theme={theme} pose={pose} />
      </g>
    </svg>
  );
}

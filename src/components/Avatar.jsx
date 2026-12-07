// 얼굴 아바타 그림. 레이어 구조:
//   1) 기본 졸라맨 골격 (항상 같음): 얼굴(타원으로 오린 사진) → 목·몸통 한 선 → 팔·다리, 팀 색 목도리
//   2) 스킨 (옷 레이어): 같은 골격 위에 겹쳐 입힌다. 산타 = 몸통 옷·소매·장갑·바지·장화 + 모자·수염.
//      소매·바지는 팔다리와 같은 회전 그룹 안에 그려 포즈·애니메이션을 그대로 따라간다.
// 좌표는 SVG 단위. 머리는 0~100 정사각형 좌표이며, 촬영 화면의 가이드·스킨도 같은 좌표를 써서
// 찍을 때 본 모습 그대로 나온다.
import { useId } from 'react';
import { avatarSrc, teamColor } from '../lib/avatar.js';

// 촬영 가이드의 얼굴 타원 (머리 0~100 좌표). lib/avatar.js 밝기 보정 영역과 같다.
export const FACE_GUIDE = { cx: 50, cy: 54, rx: 27, ry: 33 };
// 머리로 쓰는 얼굴 오림 영역 (가이드보다 조금 크게: 볼·이마 가장자리까지)
export const FACE_CUT = { cx: 50, cy: 53, rx: 31, ry: 39 };

const safeId = (id) => id.replace(/[^a-zA-Z0-9_-]/g, '');

// 사진을 찍지 않은 사람의 만화 얼굴. 이름·팀으로 정해서 같은 사람은 항상 같은 얼굴이다.
const SKINS_TONE = ['#f5d0b0', '#e8b98f', '#c68b59', '#f2c9a0', '#a86b45', '#fde0c5', '#eac09a'];
const HAIR = ['#1f1309', '#3b2314', '#111111', '#6b4423', '#2b1a10', '#9a3412', '#3f3f46'];
const hashOf = (text) => {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return h;
};

/** 만화 얼굴 (머리 좌표, 얼굴 오림 타원 안에 그린다) */
function CartoonFace({ person }) {
  const h = hashOf(`${person?.name ?? ''}|${person?.team ?? ''}`);
  const skin = SKINS_TONE[h % SKINS_TONE.length];
  const hair = HAIR[(h >>> 3) % HAIR.length];
  const long = (h >>> 6) % 3 === 0;
  const glasses = (h >>> 9) % 5 === 0;
  const smile = (h >>> 12) % 3; // 0: 웃음, 1: 활짝, 2: 미소
  return (
    <g data-cartoon="1">
      {long && <ellipse cx="50" cy="60" rx="31" ry="37" fill={hair} />}
      <ellipse cx="50" cy="38" rx="30" ry="24" fill={hair} />
      <ellipse cx="50" cy="56" rx="26" ry="32" fill={skin} />
      <ellipse cx="50" cy="29" rx="26" ry="10" fill={hair} />
      <circle cx="35" cy="63" r="4.5" fill="#fb7185" opacity="0.3" />
      <circle cx="65" cy="63" r="4.5" fill="#fb7185" opacity="0.3" />
      <ellipse cx="40" cy="51" rx="2.6" ry="3.4" fill="#111" />
      <ellipse cx="60" cy="51" rx="2.6" ry="3.4" fill="#111" />
      <path d="M34,43 L44,42 M56,42 L66,43" stroke={hair} strokeWidth="2" strokeLinecap="round" />
      <path d="M50,55 L48,62 L51,62" fill="none" stroke="#7c4a2d" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      {smile === 1 ? (
        <path d="M42,68 Q50,77 58,68 Z" fill="#b91c1c" />
      ) : (
        <path d={smile === 0 ? 'M43,68 Q50,74 57,68' : 'M45,69 Q50,72 55,69'} fill="none" stroke="#b91c1c" strokeWidth="2.2" strokeLinecap="round" />
      )}
      {glasses && (
        <g fill="none" stroke="#1f2937" strokeWidth="1.8">
          <circle cx="40" cy="51" r="7" />
          <circle cx="60" cy="51" r="7" />
          <path d="M47,51 L53,51" />
        </g>
      )}
    </g>
  );
}

/** 산타 모자 (머리 좌표, 원 위로 튀어나온다) */
export function SantaHat() {
  return (
    <g>
      <path d="M20,22 C22,0 46,-12 68,-9 C82,-7 90,3 94,13 L82,21 Z" fill="#dc2626" stroke="#991b1b" strokeWidth="2" strokeLinejoin="round" />
      <path d="M40,-1 C50,-7 60,-8 67,-6" fill="none" stroke="#f87171" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
      <rect x="15" y="17" width="70" height="14" rx="7" fill="#fff" stroke="#e2e8f0" strokeWidth="2" />
      <circle cx="94" cy="13" r="7" fill="#fff" stroke="#e2e8f0" strokeWidth="2" />
    </g>
  );
}

/** 산타 수염 + 콧수염 (머리 좌표, 입은 보이도록 가운데를 비운다) */
export function SantaBeard() {
  return (
    <g stroke="#e2e8f0" strokeWidth="1.5" strokeLinejoin="round">
      <path d="M24,68 C23,86 36,98 50,101 C64,98 77,86 76,68 C70,79 62,83 50,83 C38,83 30,79 24,68 Z" fill="#fff" />
      <ellipse cx="42" cy="66" rx="9" ry="4.5" transform="rotate(-10 42 66)" fill="#fff" />
      <ellipse cx="58" cy="66" rx="9" ry="4.5" transform="rotate(10 58 66)" fill="#fff" />
    </g>
  );
}

/** 스킨 레이어 (머리 좌표) */
export function SkinLayer({ skin, beard = true }) {
  if (skin !== 'santa') return null;
  return (
    <>
      {beard && <SantaBeard />}
      <SantaHat />
    </>
  );
}

/** 이 사람에게 입힐 스킨. 기본 테마면 모두 벗고, 사진 없는 사람(만화 얼굴)은 크리스마스 테마에서 산타 */
export function outfitOf(person, theme = 'christmas') {
  if (theme === 'basic') return 'none';
  if (!avatarSrc(person)) return 'santa';
  return person?.skin === 'santa' ? 'santa' : 'none';
}

/** 머리 (머리 좌표 0~100에 그린다). person: { aid, v, src, skin, name, team } */
function HeadShape({ person, outfit }) {
  const id = safeId(useId());
  const src = avatarSrc(person);
  const { cx, cy, rx, ry } = FACE_CUT;
  return (
    <g>
      {src ? (
        <>
          {/* 얼굴 모양(타원)만 오려 낸다. 경계는 살짝 부드럽게, 밖은 투명 (사진 자체는 그대로) */}
          <radialGradient id={`${id}g`} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={rx} gradientTransform={`translate(${cx} ${cy}) scale(1 ${ry / rx}) translate(${-cx} ${-cy})`}>
            <stop offset="0.88" stopColor="#fff" />
            <stop offset="1" stopColor="#000" />
          </radialGradient>
          <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
            <rect width="100" height="100" fill={`url(#${id}g)`} />
          </mask>
          <image href={src} x="0" y="0" width="100" height="100" preserveAspectRatio="xMidYMid slice" mask={`url(#${id}m)`} />
        </>
      ) : (
        <CartoonFace person={person} />
      )}
      <SkinLayer skin={outfit} />
    </g>
  );
}

/** 얼굴 아이콘 (순위표·진행자 목록 등). size: px. theme을 주면 테마·스킨에 따라 산타 모자·수염 */
export function FaceHead({ person, theme = 'christmas', size = 40, className = '' }) {
  const outfit = outfitOf(person, theme);
  return (
    <svg viewBox={outfit === 'santa' ? '8 -14 92 118' : '12 10 76 88'} width={size} height={size} className={`shrink-0 overflow-visible ${className}`} aria-hidden="true">
      <HeadShape person={person} outfit={outfit} />
    </svg>
  );
}

// 포즈별 팔·다리 각도 (도, 0 = 아래로 곧게, 양수 = 시계 방향)
const POSES = {
  stand: { armL: 24, armR: -24, legL: 13, legR: -13 },
  cheer: { armL: 122, armR: -122, legL: 18, legR: -18 }, // 머리가 커서 팔을 옆으로 벌려야 보인다
  run: { armL: 0, armR: 0, legL: 0, legR: 0 },
  fall: { armL: 60, armR: -20, legL: 10, legR: -25 },
  // 발도술: 준비(다리를 벌리고 오른손을 허리 칼집에) → 베기(앞다리를 내딛고 오른팔로 칼을 앞으로 뻗음)
  ready: { armL: 38, armR: -28, legL: 30, legR: -30 },
  slash: { armL: 55, armR: -100, legL: 38, legR: -58 },
  // 풍선: 오른팔을 머리 옆으로 길게 뻗어 줄을 잡는다(머리가 커서 곧게 위로 뻗으면 팔이 가려진다).
  // hold = 땅에 서서 들고 있기, hang = 매달려 떠 있기(다리를 모아 늘어뜨림)
  hold: { armL: 26, armR: -140, legL: 13, legR: -13, armRLen: 46 },
  hang: { armL: 48, armR: -140, legL: 5, legR: -3, armRLen: 46 },
};
// 골격 (SVG 좌표). 얼굴 아래 끝(약 68)에서 엉덩이까지 목·몸통이 한 선으로 이어진다.
const HEAD = 'translate(10 -6) scale(0.8)'; // 머리 좌표 → 몸 좌표 (얼굴 아래 끝 ≈ 67.6)
const NECK_TOP = 64;
const SHOULDER = [50, 82];
const HIP = [50, 122];
const ARM = 30;
const LEG = 34;
const LINE = '#f8fafc';
/** 풍선 줄을 잡은 손 위치 (hold·hang 포즈, 몸 좌표) */
export const BALLOON_HAND = (() => {
  const a = (POSES.hang.armR * Math.PI) / 180;
  return [SHOULDER[0] - POSES.hang.armRLen * Math.sin(a), SHOULDER[1] + POSES.hang.armRLen * Math.cos(a)];
})();
const RED = '#dc2626';

/** 팔 또는 다리: 기본 선 + (산타) 소매·바지와 장갑·장화. 같은 회전 그룹이라 포즈를 그대로 따라간다 */
function Limb({ at, len, angle, swing, outfit, kind, sword }) {
  const [x, y] = at;
  const end = y + len;
  return (
    <g transform={`rotate(${angle} ${x} ${y})`}>
      <g className={swing} style={swing ? { transformOrigin: `${x}px ${y}px`, transformBox: 'view-box' } : undefined}>
        <line x1={x} y1={y} x2={x} y2={end} stroke={LINE} strokeWidth="5" strokeLinecap="round" />
        {outfit === 'santa' &&
          (kind === 'arm' ? (
            <>
              <line x1={x} y1={y + 2} x2={x} y2={end - 4} stroke={RED} strokeWidth="9" strokeLinecap="round" />
              <line x1={x - 5} y1={end - 4} x2={x + 5} y2={end - 4} stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
              <circle cx={x} cy={end + 1} r="5" fill="#fff" stroke="#e2e8f0" strokeWidth="1" />
            </>
          ) : (
            <>
              <line x1={x} y1={y} x2={x} y2={end - 4} stroke={RED} strokeWidth="9" strokeLinecap="round" />
              <ellipse cx={x} cy={end + 1} rx="7" ry="5" fill="#111827" />
            </>
          ))}
        {sword && <Blade x={x} y={end} />}
      </g>
    </g>
  );
}

/** 손에 쥔 칼 (팔 끝에서 팔 방향으로 뻗는다) */
function Blade({ x, y }) {
  return (
    <g>
      <line x1={x} y1={y - 3} x2={x} y2={y + 6} stroke="#78350f" strokeWidth="4" strokeLinecap="round" />
      <line x1={x - 6} y1={y + 6} x2={x + 6} y2={y + 6} stroke="#facc15" strokeWidth="3" strokeLinecap="round" />
      <path d={`M${x - 2.2},${y + 7} L${x + 2.2},${y + 7} L${x + 1.2},${y + 52} L${x},${y + 57} Z`} fill="#e2e8f0" stroke="#94a3b8" strokeWidth="0.8" />
    </g>
  );
}

/** 허리에 찬 칼집. drawn: 칼을 뽑았으면 칼집만, 아니면 손잡이까지 */
function Scabbard({ drawn }) {
  return (
    <g>
      <line x1="26" y1="134" x2="64" y2="114" stroke="#1e293b" strokeWidth="5.5" strokeLinecap="round" />
      <line x1="26" y1="134" x2="64" y2="114" stroke="#7c2d12" strokeWidth="3.5" strokeLinecap="round" />
      {!drawn && (
        <>
          <line x1="62" y1="109" x2="67" y2="119" stroke="#facc15" strokeWidth="3" strokeLinecap="round" />
          <line x1="66" y1="113" x2="74" y2="109" stroke="#78350f" strokeWidth="4" strokeLinecap="round" />
        </>
      )}
    </g>
  );
}

/** 산타 옷 몸통 (기본 몸통 선 위에 겹친다) */
function SantaSuit() {
  return (
    <g>
      <path d="M40,76 Q50,73 60,76 L65,123 Q50,129 35,123 Z" fill={RED} stroke="#991b1b" strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="47" y="77" width="6" height="42" fill="#fff" />
      <rect x="36.5" y="101" width="27" height="7" fill="#111827" />
      <rect x="45" y="100" width="10" height="9" rx="1.5" fill="none" stroke="#facc15" strokeWidth="2" />
      <path d="M35.5,122 Q50,128 64.5,122" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
    </g>
  );
}

/**
 * 졸라맨 아바타. theme: 'christmas'(각자 고른 스킨) | 'basic'(모두 스킨 없이)
 * pose: stand | cheer | run | fall | ready | slash | hold | hang,  size: 가로 px (세로는 비율대로)
 */
export function StickAvatar({ person, theme = 'christmas', pose = 'stand', size = 100, className = '', style, motionDelay }) {
  return (
    <svg viewBox="-15 -16 130 196" width={size} height={(size * 196) / 130} className={`overflow-visible ${className}`} style={style} aria-hidden="true">
      <StickBody person={person} theme={theme} pose={pose} motionDelay={motionDelay} />
    </svg>
  );
}

/** 졸라맨 몸 그림 (SVG 안에 넣는 <g>, 몸 좌표). 풍선처럼 같은 좌표에 다른 그림을 겹칠 때 쓴다 */
export function StickBody({ person, theme = 'christmas', pose = 'stand', motionDelay }) {
  const outfit = outfitOf(person, theme);
  const p = POSES[pose] ?? POSES.stand;
  const scarf = teamColor(person?.team);
  const swingA = pose === 'run' ? 'av-swing' : '';
  const swingB = pose === 'run' ? 'av-swing av-swing-rev' : '';
  // 사람마다 숨쉬기 박자를 조금씩 다르게 (모두 똑같이 움직이면 어색하다)
  const delay = `${-((person?.name?.length ?? 0) * 0.37 + (person?.name?.codePointAt(0) ?? 0) * 0.013) % 2.4}s`;
  const motion = { cheer: 'av-jump', fall: 'av-fall', stand: 'av-bob', ready: 'av-bob', hold: 'av-bob', run: 'av-run-bob' }[pose] ?? '';
  const blade = pose === 'ready' || pose === 'slash';

  return (
    <g className={motion} style={{ animationDelay: motionDelay ?? (pose === 'stand' || pose === 'hold' ? delay : undefined) }}>
      {/* 1) 기본 골격 + 옷 (다리 → 몸통 → 팔 순서로 겹친다) */}
      <Limb at={HIP} len={LEG} angle={p.legL} swing={swingA} outfit={outfit} kind="leg" />
      <Limb at={HIP} len={LEG} angle={p.legR} swing={swingB} outfit={outfit} kind="leg" />
      <line x1="50" y1={NECK_TOP} x2={HIP[0]} y2={HIP[1]} stroke={LINE} strokeWidth="5" strokeLinecap="round" />
      {outfit === 'santa' && <SantaSuit />}
      {blade && <Scabbard drawn={pose === 'slash'} />}
      <Limb at={SHOULDER} len={ARM} angle={p.armL} swing={swingB} outfit={outfit} kind="arm" />
      <Limb at={SHOULDER} len={p.armRLen ?? ARM} angle={p.armR} swing={swingA} outfit={outfit} kind="arm" sword={pose === 'slash'} />
      {/* 목도리 (팀 색): 목 아래쪽에 얇게 */}
      <path d="M55,75 L59,90 L53,91 L50,77 Z" fill={scarf} stroke="#0f172a" strokeOpacity="0.3" strokeWidth="1" />
      <path d="M39,71 Q50,77 61,71 L61,76 Q50,82 39,76 Z" fill={scarf} stroke="#0f172a" strokeOpacity="0.3" strokeWidth="1" />
      {/* 2) 머리 + 머리 스킨 (모자·수염) */}
      <g transform={HEAD}>
        <HeadShape person={person} outfit={outfit} />
      </g>
    </g>
  );
}

// 반응속도 결과 발도술 연출 (docs/specs/reaction-slash.md).
// 1등 졸라맨이 왼쪽에서 칼집에 손을 얹고 있다가, 번쩍임과 함께 오른쪽 끝까지 돌진하며 베고,
// 가운데에 선 나머지 졸라맨들이 차례로 쓰러진다. 약 3초 뒤(또는 화면을 누르면) onDone.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StickAvatar } from './Avatar.jsx';

// 단계별 시작 시각(ms)
const T = { dash: 700, fall: 1000, cheer: 1750, done: 3200 };
const RATIO = 196 / 130; // 졸라맨 세로/가로

const GAP = 6;
const ROW_STEP = 0.55; // 뒷줄은 앞줄보다 졸라맨 키의 55%만큼 위에 선다 (몸은 앞줄 머리 뒤로 가리고 얼굴은 보이게)
const MAX_ROWS = 4;

/** 가운데 무리 배치: n명이 최대 4줄(뒷줄이 앞줄 뒤로 겹침)로 들어가는 가장 큰 졸라맨 크기 */
function crowdLayout(n, w, h) {
  let s = 140;
  for (; s > 24; s -= 2) {
    const perRow = Math.max(1, Math.floor(w / (s + GAP)));
    const rows = Math.ceil(n / perRow);
    if (rows <= MAX_ROWS && s * RATIO * (1 + (rows - 1) * ROW_STEP) <= h) break;
  }
  const perRow = Math.max(1, Math.floor(w / (s + GAP)));
  const place = (i) => {
    const r = Math.floor(i / perRow);
    const c = i % perRow;
    const inRow = Math.min(perRow, n - r * perRow);
    // 뒷줄 사람이 앞줄 사람 바로 뒤에 숨지 않도록, 앞줄과 같은 자리에 서게 되면 반 칸 엇갈리게
    const sameSpots = (inRow - Math.min(perRow, n)) % 2 === 0;
    const offset = r % 2 && sameSpots ? (s + GAP) / 2 : 0;
    const x = Math.min(w - s, (w - (inRow * (s + GAP) - GAP)) / 2 + c * (s + GAP) + offset);
    return { r, c, x, y: r * s * RATIO * ROW_STEP };
  };
  return { s, perRow, place };
}

/** rows: reaction view의 results. 유효 기록이 있는 사람이 1명 이상일 때만 쓴다. */
export default function SlashIntro({ rows, theme, onDone }) {
  const ref = useRef(null);
  const [box, setBox] = useState(null);
  const [phase, setPhase] = useState('ready');
  const done = useRef(onDone);
  done.current = onDone;

  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const timers = [
      setTimeout(() => setPhase('dash'), T.dash),
      setTimeout(() => setPhase('fall'), T.fall),
      setTimeout(() => setPhase('cheer'), T.cheer),
      setTimeout(() => done.current(), T.done),
    ];
    return () => timers.forEach(clearTimeout);
  }, []);

  const winner = rows.find((r) => r.rank === 1 && !r.falseStart);
  const others = rows.filter((r) => r !== winner);
  const at = { ready: 0, dash: 1, fall: 2, cheer: 3 }[phase];

  // 크기·위치 계산
  let stage = null;
  if (box && winner) {
    const ws = Math.min((box.h * 0.62) / RATIO, box.w * 0.15);
    const side = ws + box.w * 0.05; // 양쪽 출발·도착 영역 폭
    const crowdW = Math.max(60, box.w - side * 2);
    const crowdH = box.h * 0.8;
    const crowd = crowdLayout(others.length, crowdW, crowdH);
    const endX = box.w - ws - box.w * 0.02;
    stage = { ws, side, crowdW, crowdH, crowd, startX: box.w * 0.02, endX };
  }
  const winnerPose = at === 0 ? 'ready' : at < 3 ? 'slash' : 'cheer';
  // 왼쪽 사람부터 차례로 쓰러진다 (같은 세로줄은 거의 동시에)
  const stagger = stage ? Math.min(90, 650 / stage.crowd.perRow) : 0;

  return (
    <div
      ref={ref}
      data-slash-intro
      onClick={() => done.current()}
      className="relative min-h-0 flex-1 cursor-pointer overflow-hidden rounded-3xl bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-900"
    >
      {/* 바닥선 */}
      <div className="absolute inset-x-0 bottom-[6%] h-px bg-slate-600/60" />
      {stage && (
        <>
          {/* 가운데: 나머지 참가자 */}
          <div className="absolute bottom-[6%]" style={{ left: stage.side, width: stage.crowdW, height: stage.crowdH }}>
            {others.map((r, i) => {
              const tie = r.rank === 1;
              const pose = at >= 2 ? (tie ? 'cheer' : 'fall') : 'stand';
              const pos = stage.crowd.place(i);
              return (
                <div
                  key={i}
                  data-crowd
                  className={`absolute ${r.falseStart ? 'opacity-40' : ''}`}
                  style={{ left: pos.x, bottom: pos.y, zIndex: 10 - pos.r, filter: pos.r ? `brightness(${1 - pos.r * 0.15})` : undefined }}
                >
                  <StickAvatar person={r.face} theme={theme} pose={pose} size={stage.crowd.s} motionDelay={pose === 'fall' ? `${pos.c * stagger + pos.r * 40}ms` : undefined} />
                </div>
              );
            })}
          </div>

          {/* 칼자국 (돌진 직후) */}
          {at >= 1 && (
            <>
              {/* 두 줄이 무리 한가운데에서 X자로 엇갈린다 */}
              <div className="sl-cut absolute z-20 h-[6px] rounded-full" style={{ left: stage.side * 0.6, width: stage.crowdW + stage.side * 0.8, bottom: '18%', rotate: '-11deg' }} />
              <div className="sl-cut absolute z-20 h-[4px] rounded-full" style={{ left: stage.side * 0.6, width: stage.crowdW + stage.side * 0.8, bottom: '52%', rotate: '10deg', animationDelay: '60ms' }} />
            </>
          )}

          {/* 잔상 (돌진하는 동안) */}
          {at === 1 &&
            [0.25, 0.5, 0.75].map((f) => (
              <div key={f} className="sl-ghost absolute bottom-[6%] z-20" style={{ left: stage.startX + (stage.endX - stage.startX) * f, animationDelay: `${f * 120}ms` }}>
                <StickAvatar person={winner.face} theme={theme} pose="slash" size={stage.ws} />
              </div>
            ))}

          {/* 1등 */}
          <div
            data-winner={winnerPose}
            className="absolute bottom-[6%] z-30"
            style={{
              left: 0,
              transform: `translateX(${at === 0 ? stage.startX : stage.endX}px)`,
              transition: 'transform 0.18s cubic-bezier(0.8, 0, 0.2, 1)',
            }}
          >
            <StickAvatar person={winner.face} theme={theme} pose={winnerPose} size={stage.ws} />
          </div>
        </>
      )}

      {/* 번쩍임 */}
      {at === 1 && <div className="sl-flash pointer-events-none absolute inset-0 z-40 bg-white" />}

      {/* 1등 발표 */}
      {at === 3 && winner && (
        <p data-slash-title className="sl-pop absolute inset-x-0 top-[6%] z-40 text-center text-6xl font-black text-amber-300 drop-shadow-[0_4px_0_rgba(0,0,0,0.6)]">
          ⚡ 1등 {winner.name} · {winner.ms}ms
        </p>
      )}
      <p className="absolute right-4 bottom-2 text-sm text-slate-500">화면을 누르면 결과로 넘어가요</p>
    </div>
  );
}

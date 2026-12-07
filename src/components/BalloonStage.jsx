// 풍선 버티기 보드 무대 (docs/specs/balloon.md).
// 아래는 땅, 위는 하늘. 하늘 높이 = 점수이고 꼭대기(산타 NPC) = 이번 범위의 최대 시간을 버텼을 때의 점수.
// - NpcDemo: 참가 받는 동안 산타가 풍선을 최대로 불어 하늘 꼭대기로 떠오르는 시범을 반복한다.
// - BalloonStage: 부풀기·터짐·결과 연출. 풍선 크기·점수는 서버 시계(startAt)로 각자 그린다.
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { serverNow } from '../lib/socket.js';
import { BALLOON_MAX_R, BALLOON_MIN_R, BalloonRider, NPC_COLOR, RIDER_RATIO, radiusOf } from './Balloon.jsx';

// 사진이 없어 크리스마스 테마에서는 산타 옷을 입는다. 만화 얼굴은 이름으로 정해지며 이 이름이 밝은 피부·짧은 머리다
export const NPC = { name: '산타 할아버지', team: '' };
const keyOf = (p) => `${p.name}|${p.team ?? ''}`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** 무대 크기 재기 */
function useBox() {
  const ref = useRef(null);
  const [box, setBox] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, box];
}

/** 무대 좌표: 땅 높이, 졸라맨 크기, 점수 → 발 위치(y) */
function layout({ w, h }) {
  const groundH = clamp(h * 0.2, 80, 150);
  const groundTop = h - groundH;
  const fw = clamp(w * 0.055, 40, 76); // 하늘에 뜬 졸라맨 가로 크기
  const fh = fw * RIDER_RATIO;
  const topFeet = fh * 1.15 + 12; // 꼭대기(산타, 1.15배 크기)의 발 위치
  const lowFeet = groundTop - 4; // 0점의 발 위치
  const feetY = (score, max) => lowFeet - (Math.min(score, max) / max) * (lowFeet - topFeet);
  // 떠오른 순서대로 좌우 자리 (가운데 60% 안에 고르게 흩어지게, 결과 연출에서 화면을 확대해도 보이도록)
  const laneX = (order) => w * 0.2 + (((order * 0.618034 + 0.13) % 1) * w * 0.6) - fw / 2;
  return { w, h, groundH, groundTop, fw, fh, topFeet, lowFeet, feetY, laneX };
}

const SKY = 'bg-gradient-to-b from-slate-950 via-indigo-950 to-sky-900';

/** 하늘 눈금 (점수) */
function Scale({ L, max }) {
  const step = max > 200 ? 100 : 50;
  const marks = [];
  for (let s = step; s < max; s += step) marks.push(s);
  return marks.map((s) => (
    <div key={s} className="absolute inset-x-0 border-t border-dashed border-white/10" style={{ top: L.feetY(s, max) }}>
      <span className="absolute left-2 -translate-y-full text-xs font-bold text-white/30">{s}점</span>
    </div>
  ));
}

/** 땅 */
function Ground({ L, children }) {
  return (
    <div className="absolute inset-x-0 bottom-0 border-t-4 border-emerald-900 bg-gradient-to-b from-emerald-800 to-emerald-950" style={{ height: L.groundH }}>
      {children}
    </div>
  );
}

/** 하늘에 뜬 사람 하나 (이름·점수 표). rise: 땅에서 떠오르는 애니메이션 */
const Flyer = memo(function Flyer({ person, theme, score, max, L, x, rise, lit, dim, hidden, color, label }) {
  const top = L.feetY(score, max) - L.fh;
  return (
    <div
      data-flyer={person.name}
      className={`absolute ${rise ? 'bl-rise' : ''}`}
      style={{
        left: x,
        top,
        width: L.fw,
        '--bl-rise': `${L.lowFeet - L.feetY(score, max) + 20}px`,
        zIndex: lit ? 20 : 10,
        filter: lit ? 'drop-shadow(0 0 10px #fde68a) drop-shadow(0 0 4px #fff)' : undefined,
      }}
    >
      <BalloonRider person={person} theme={theme} r={radiusOf(score, max)} color={color} pose="hang" sway size={L.fw} />
      <p
        className={`absolute left-1/2 mt-0.5 -translate-x-1/2 rounded-full px-2 text-center leading-tight font-black whitespace-nowrap transition-all duration-300 ${
          hidden ? 'opacity-0' : lit ? 'scale-150 bg-amber-400 text-slate-900' : dim ? 'bg-black/30 text-white/50' : 'bg-black/50 text-white'
        }`}
        style={{ fontSize: Math.max(11, L.fw * 0.2) }}
      >
        {label ?? `${person.name.replace(/ \(.+\)$/, '')} ${score}`}
      </p>
    </div>
  );
});

/** 땅에 서서 풍선을 들고 있는 사람들 (한 줄, 넘치면 "외 N명") */
function GroundCrowd({ people, theme, L, startAt, max, popped, popScore }) {
  const n = people.length;
  const gs = clamp((L.w - 40) / Math.max(1, n) - 8, 40, L.fw * 1.1);
  const cap = Math.max(1, Math.floor((L.w - 40) / (gs + 8)));
  const shown = n > cap ? people.slice(0, cap - 1) : people;
  const more = n - shown.length;
  const elapsed = (serverNow() - startAt) / 1000;
  return (
    <div className="absolute inset-x-0 flex items-end justify-center gap-2" style={{ bottom: L.groundH * 0.25 }}>
      {shown.map((p) => (
        <div key={keyOf(p)} data-ground={p.name} style={{ width: gs }}>
          {popped ? (
            <BalloonRider person={p} theme={theme} r={radiusOf(popScore ?? max, max)} pose="fall" size={gs} />
          ) : (
            <BalloonRider person={p} theme={theme} r={BALLOON_MAX_R} pose="hold" grow={{ duration: max / 10, delay: -elapsed }} size={gs} />
          )}
        </div>
      ))}
      {more > 0 && <span className="mb-6 shrink-0 rounded-full bg-black/40 px-3 py-1 text-lg font-black text-white">외 {more}명</span>}
    </div>
  );
}

/** 참가 받기 중 산타 시범: 땅에서 풍선을 최대로 불고(2.6초) → 꼭대기로 떠오르고(3초) → 잠시 떠 있다가 다시 */
export function NpcDemo({ theme, joined = [] }) {
  const [ref, box] = useBox();
  const [cycle, setCycle] = useState(0);
  const [phase, setPhase] = useState('grow');
  useEffect(() => {
    setPhase('grow');
    const timers = [setTimeout(() => setPhase('rise'), 2600), setTimeout(() => setPhase('fade'), 7200), setTimeout(() => setCycle((c) => c + 1), 7700)];
    return () => timers.forEach(clearTimeout);
  }, [cycle]);
  const L0 = box && layout(box);
  // 시범 무대는 폭이 좁아서 졸라맨 크기를 높이 기준으로 정한다
  const fw = L0 && clamp(L0.h * 0.13, 50, 110);
  const L = L0 && { ...L0, fw, fh: fw * RIDER_RATIO, topFeet: fw * RIDER_RATIO + 56 };
  return (
    <div ref={ref} data-npc-demo={phase} className={`relative min-h-0 flex-1 overflow-hidden rounded-3xl ${SKY}`}>
      {L && (
        <>
          <Ground L={L}>
            {joined.length > 0 && (
              <div className="absolute inset-x-0 bottom-2 flex items-end justify-center gap-1 overflow-hidden px-4">
                {joined.slice(0, Math.floor((L.w - 40) / (L.fw * 0.75 + 4))).map((p) => (
                  <div key={keyOf(p)} className="av-enter" style={{ width: L.fw * 0.75 }}>
                    <BalloonRider person={p} theme={theme} r={BALLOON_MIN_R} pose="hold" size={L.fw * 0.75} />
                  </div>
                ))}
              </div>
            )}
          </Ground>
          <div
            key={cycle}
            className="absolute"
            style={{
              left: L.w / 2 - L.fw * 0.75,
              width: L.fw * 1.5,
              top: (phase === 'grow' ? L.lowFeet + L.groundH * 0.2 : L.topFeet + L.fh * 0.5) - L.fh * 1.5,
              opacity: phase === 'fade' ? 0 : 1,
              transition: phase === 'rise' ? 'top 3s cubic-bezier(0.45, 0, 0.3, 1)' : 'opacity 0.4s',
            }}
          >
            <BalloonRider
              person={NPC}
              theme={theme}
              r={BALLOON_MAX_R}
              color={NPC_COLOR}
              pose={phase === 'grow' ? 'hold' : 'hang'}
              sway={phase !== 'grow'}
              grow={phase === 'grow' ? { duration: 2.5, delay: 0 } : undefined}
              size={L.fw * 1.5}
            />
          </div>
          <p className="absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-black/40 px-4 py-1 text-xl font-black whitespace-nowrap text-amber-200">
            {phase === 'grow' ? '🎅 산타의 시범: 풍선을 크게 불수록…' : '…더 높이 날아올라요! 단, 너무 크면 펑! 💥'}
          </p>
        </>
      )}
    </div>
  );
}

/** 현재 점수 (0.1초마다 다시 그림) */
function useScore(startAt, running) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(serverNow()), 100);
    return () => clearInterval(t);
  }, [running]);
  return Math.floor((now - startAt) / 100);
}

const CAMERA = { pop: 1000, zoom: 1.45, toGround: 700, pan: 3200, final: 2300 };

/**
 * 부풀기·터짐·결과 연출 무대. b: balloon view. intro: 터진 뒤 결과 연출을 보여 줄지(판마다 한 번), onDone: 연출 끝
 */
export function BalloonStage({ b, theme, intro, onDone }) {
  const [ref, box] = useBox();
  const L = box && layout(box);
  const max = b.maxScore;
  const popped = b.status === 'popped';
  const score = useScore(b.startAt, !popped);
  const counting = score < 0;
  const flyers = b.players.filter((p) => p.stopped);
  const ground = b.players.filter((p) => !p.stopped);

  // 처음 그릴 때 이미 떠 있던 사람은 떠오르는 애니메이션 없이 제자리 (새로고침)
  const seen = useRef(null);
  if (seen.current === null) seen.current = new Set(flyers.map(keyOf));

  // 결과 연출 (약 7초): pop(터짐) → ground(땅으로 확대) → pan(꼭대기까지) → final(전체 보기 + 1등 문구) → onDone
  const [phase, setPhase] = useState(popped && intro ? 'pop' : null);
  const [panAt, setPanAt] = useState(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!popped || !intro) return;
    setPhase('pop');
    if (!flyers.length) {
      const t = setTimeout(() => done.current?.(), 2600);
      return () => clearTimeout(t);
    }
    const t1 = CAMERA.pop;
    const t2 = t1 + CAMERA.toGround;
    const t3 = t2 + CAMERA.pan;
    const timers = [
      setTimeout(() => setPhase('ground'), t1),
      setTimeout(() => {
        setPhase('pan');
        setPanAt(performance.now());
      }, t2),
      setTimeout(() => setPhase('final'), t3),
      setTimeout(() => done.current?.(), t3 + CAMERA.final),
    ];
    return () => timers.forEach(clearTimeout);
  }, [popped, intro, b.round]); // 판(round)마다 한 번 (flyers는 터진 뒤 바뀌지 않는다)

  // 화면 이동 중 지금 보고 있는 높이 (0.1초마다)
  const [, tick] = useState(0);
  useEffect(() => {
    if (phase !== 'pan') return;
    const t = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(t);
  }, [phase]);

  let world = { transform: 'none', transition: 'transform 0.6s ease-in-out' };
  let focus = null;
  let ranked = [];
  if (L && phase && flyers.length) {
    const Z = CAMERA.zoom;
    const fMin = L.h / (2 * Z);
    const fMax = L.h - L.h / (2 * Z);
    const fGround = clamp(L.lowFeet - L.fh / 2, fMin, fMax);
    const top = flyers.reduce((a, p) => (p.score > a.score ? p : a), flyers[0]);
    const fTop = clamp(L.feetY(top.score, max) - L.fh * 0.7, fMin, fMax);
    const at = (f) => ({ transform: `translateY(${L.h / 2 - f * Z}px) scale(${Z})`, transformOrigin: '50% 0' });
    if (phase === 'ground') world = { ...at(fGround), transition: `transform ${CAMERA.toGround}ms ease-out` };
    if (phase === 'pan') {
      world = { ...at(fTop), transition: `transform ${CAMERA.pan}ms linear` };
      const p = panAt ? clamp((performance.now() - panAt) / CAMERA.pan, 0, 1) : 0;
      focus = fGround + (fTop - fGround) * p;
    }
    // 마지막: 다시 전체를 보여 주며 1등을 강조
    // (같은 꼴의 transform으로 되돌려야 브라우저가 안정적으로 애니메이션한다. 'none'으로 바꾸면 가끔 확대된 채 멈췄다)
    if (phase === 'final') world = { transform: 'translateY(0px) scale(1)', transformOrigin: '50% 0', transition: 'transform 0.8s ease-in-out' };
    ranked = [...flyers].sort((a, c) => c.score - a.score);
  }
  const best = ranked[0];
  const firsts = ranked.filter((p) => best && p.score === best.score);

  return (
    <div ref={ref} data-balloon-stage={phase ?? b.status} onClick={() => phase && done.current?.()} className={`relative min-h-0 flex-1 overflow-hidden rounded-3xl ${SKY} ${phase ? 'cursor-pointer' : ''}`}>
      {L && (
        <div className="absolute inset-0" style={world}>
          <Scale L={L} max={max} />
          {/* 꼭대기 산타 (오른쪽 위: 가운데 위에는 점수·1등 문구가 나온다) */}
          <Flyer person={NPC} theme={theme} score={max} max={max} L={{ ...L, fw: L.fw * 1.15, fh: L.fh * 1.15 }} x={L.w * 0.86 - (L.fw * 1.15) / 2} color={NPC_COLOR} label="🎅 산타" />
          {flyers.map((p) => {
            // 화면 이동 중: 화면 가운데를 지나간 사람만 이름표가 나오고, 그중 가장 최근(가장 높은) 사람을 강조
            const yOf = (o) => L.feetY(o.score, max) - L.fh / 2;
            const isPassed = (o) => focus === null || yOf(o) >= focus - L.fh * 0.2;
            const passed = isPassed(p);
            const latest = focus !== null && passed && !flyers.some((o) => o.score > p.score && isPassed(o));
            const lit = phase === 'final' ? firsts.includes(p) : latest;
            return (
              <Flyer
                key={keyOf(p)}
                person={p}
                theme={theme}
                score={p.score}
                max={max}
                L={L}
                x={L.laneX(p.order)}
                rise={!seen.current.has(keyOf(p))}
                lit={lit}
                hidden={!passed}
                dim={phase === 'final' && !lit}
              />
            );
          })}
          <Ground L={L}>
            {ground.length > 0 && <GroundCrowd people={ground} theme={theme} L={L} startAt={b.startAt} max={max} popped={popped} popScore={b.popScore} />}
          </Ground>
        </div>
      )}

      {/* 점수판 */}
      {!popped && !counting && (
        <div className="pointer-events-none absolute top-4 left-5 rounded-2xl bg-black/40 px-5 py-2">
          <p data-balloon-score className="font-mono text-6xl leading-none font-black text-amber-300">{score}점</p>
          <p className="mt-1 text-xl font-bold text-white">
            땅에 남은 사람 {b.left}명 · 떠오른 사람 {flyers.length}명
          </p>
        </div>
      )}
      {!popped && counting && (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-[10rem] font-black text-white drop-shadow-lg">{Math.ceil(-score / 10)}</p>
      )}
      {popped && (phase === 'pop' || !phase) && (
        <p className="sl-pop pointer-events-none absolute inset-x-0 top-[30%] text-center text-9xl font-black text-rose-400 drop-shadow-[0_6px_0_rgba(0,0,0,0.6)]">
          {flyers.length ? '펑! 💥' : '모두 펑! 🎈'}
        </p>
      )}
      {phase === 'final' && best && (
        <p data-balloon-title className="sl-pop pointer-events-none absolute inset-x-0 top-5 text-center text-5xl font-black text-amber-300 drop-shadow-[0_4px_0_rgba(0,0,0,0.6)]">
          🎈 1등 {firsts.map((p) => p.name.replace(/ \(.+\)$/, '')).join('·')} · 산타까지 {max - best.score}점!
        </p>
      )}
      {phase && <p className="absolute right-4 bottom-2 text-sm text-white/50">화면을 누르면 결과로 넘어가요</p>}
    </div>
  );
}

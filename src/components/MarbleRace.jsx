// 경품 추첨 구슬 낙하 장면. 서버가 정한 시드·출발 순서로 같은 계산을 재생한다(서버 시계 기준이라 기기끼리 맞춰진다).
import { useEffect, useRef, useState } from 'react';
import { buildCourse, createRace, timeline, R, SPS, W } from '../../shared/marbles.js';
import { serverNow } from '../lib/socket.js';

const colorOf = (i) => `hsl(${(i * 137.508) % 360} 85% 62%)`;
const shortName = (name) => (name.length > 4 ? name.slice(0, 4) : name);

/**
 * draw: 서버의 draw 상태 (seed, entrants, startAt, firstStep, endStep, count)
 * wide: 공용 보드처럼 넓은 화면이면 순위표를 옆에, 아니면 아래에 둔다.
 */
export default function MarbleRace({ draw, wide = false }) {
  const canvasRef = useRef(null);
  const [standings, setStandings] = useState([]);
  const [countdown, setCountdown] = useState(null);
  const { seed, entrants, startAt, firstStep, endStep, count, round } = draw;

  useEffect(() => {
    if (seed === null || !entrants.length) return;
    const course = buildCourse();
    const race = createRace(seed, entrants.length, course);
    const tl = timeline(firstStep, endStep);
    const finishRank = new Map(); // 구슬 번호 → 도착 순위
    let raf = 0;
    let camTop = -34;
    let lastPanel = 0;

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ms = serverNow() - startAt;

      // 따라잡기 (새로고침으로 늦게 들어와도 한 번에 계산). 당첨자가 정해진 뒤에도 20초 더 굴러가게 둔다.
      const target = Math.min(endStep + SPS * 20, tl.stepAt(ms));
      while (race.stepCount < target) race.step();
      race.finished.forEach((index, i) => finishRank.set(index, i + 1));

      // 캔버스 크기 (CSS 크기 × 화면 배율)
      const dpr = window.devicePixelRatio || 1;
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }
      const scale = (canvas.width / W) * 0.96;
      const offsetX = canvas.width * 0.02;
      const viewH = canvas.height / scale;

      // 카메라: 아직 도착하지 않은 구슬 중 가장 앞선 구슬을 따라간다
      let lead = -34;
      for (const m of race.marbles) if (!m.done && m.y > lead) lead = m.y;
      if (race.finished.length) lead = Math.max(lead, course.finishY);
      const want = ms < 0 ? -34 : Math.min(course.height + 6 - viewH, Math.max(-34, lead - viewH * 0.55));
      camTop += (want - camTop) * 0.12;

      const ctx = canvas.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#0b1020';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(scale, 0, 0, scale, offsetX, -camTop * scale);
      const visible = (y, pad = 6) => y > camTop - pad && y < camTop + viewH + pad;

      // 결승선 (체크무늬)
      if (visible(course.finishY)) {
        for (let x = 0; x < W; x += 2) {
          ctx.fillStyle = (x / 2) % 2 ? '#e2e8f0' : '#0f172a';
          ctx.fillRect(x, course.finishY, 2, 1);
          ctx.fillStyle = (x / 2) % 2 ? '#0f172a' : '#e2e8f0';
          ctx.fillRect(x, course.finishY + 1, 2, 1);
        }
      }
      // 벽
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#475569';
      for (const w of course.walls) {
        if (!visible(w.ay, 60) && !visible(w.by, 60)) continue;
        ctx.lineWidth = w.r * 2;
        ctx.beginPath();
        ctx.moveTo(w.ax, w.ay);
        ctx.lineTo(w.bx, w.by);
        ctx.stroke();
      }
      // 핀
      ctx.fillStyle = '#94a3b8';
      for (const p of course.pins) {
        if (!visible(p.y)) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      // 회전 막대
      ctx.strokeStyle = '#f59e0b';
      for (const s of race.spinners) {
        if (!visible(s.cy, 20)) continue;
        ctx.lineWidth = s.r * 2;
        ctx.beginPath();
        ctx.moveTo(s.cx - s.dx * s.half, s.cy - s.dy * s.half);
        ctx.lineTo(s.cx + s.dx * s.half, s.cy + s.dy * s.half);
        ctx.stroke();
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(s.cx, s.cy, 1, 0, Math.PI * 2);
        ctx.fill();
      }
      // 구슬 + 이름
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      // 이름 글씨는 화면이 좁아도 최소 11px로 보이게 한다
      ctx.font = `bold ${Math.max(2.4, (11 * dpr) / scale)}px sans-serif`;
      for (const m of race.marbles) {
        if (!visible(m.y)) continue;
        const e = entrants[m.i];
        ctx.fillStyle = colorOf(m.i);
        ctx.beginPath();
        ctx.arc(m.x, m.y, R, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = e.mine ? 0.7 : 0.25;
        ctx.strokeStyle = e.mine ? '#ffffff' : 'rgba(0,0,0,0.6)';
        ctx.stroke();
        const rank = finishRank.get(m.i);
        const label = rank ? `${rank}등 ${shortName(e.name)}` : e.mine ? `나 ${shortName(e.name)}` : shortName(e.name);
        ctx.lineWidth = 0.5;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText(label, m.x, m.y - R - 0.3);
        ctx.fillStyle = rank && rank <= count ? '#fde047' : '#ffffff';
        ctx.fillText(label, m.x, m.y - R - 0.3);
      }

      // 순위표 (초당 5번 갱신)
      const t = performance.now();
      if (t - lastPanel > 200) {
        lastPanel = t;
        const finished = race.finished.map((index, i) => ({ index, rank: i + 1 }));
        const running = race.marbles
          .filter((m) => !m.done)
          .sort((a, b) => b.y - a.y)
          .map((m) => ({ index: m.i, rank: null }));
        setStandings([...finished, ...running].slice(0, wide ? 10 : 5));
        setCountdown(ms < 0 ? Math.ceil(-ms / 1000) : null);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // 같은 라운드에서는 출발 정보가 바뀌지 않으므로 라운드가 바뀔 때만 처음부터 다시 그린다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, seed, wide]);

  const panel = (
    <ol className={`flex flex-col gap-1 ${wide ? 'text-2xl' : 'text-sm'}`}>
      {standings.map(({ index, rank }, i) => {
        const e = entrants[index];
        const winner = rank && rank <= count;
        return (
          <li
            key={index}
            className={`flex items-center gap-2 rounded-lg px-3 py-1 ${winner ? 'bg-amber-400 font-black text-slate-900' : 'bg-slate-800'} ${e?.mine ? 'ring-2 ring-white' : ''}`}
          >
            <span className="w-3 h-3 shrink-0 rounded-full" style={{ background: colorOf(index) }} />
            <span className="w-10 shrink-0 font-bold">{rank ? `${rank}등` : `${i + 1}위`}</span>
            <span className="min-w-0 flex-1 truncate font-bold">{e?.name}</span>
            {rank && <span>🏁</span>}
          </li>
        );
      })}
    </ol>
  );

  return (
    <div className={`flex min-h-0 flex-1 gap-4 ${wide ? 'flex-row' : 'flex-col'}`}>
      <div className={`relative min-h-0 overflow-hidden rounded-2xl ${wide ? 'flex-1' : 'h-[58vh]'}`}>
        <canvas ref={canvasRef} className="block h-full w-full" />
        {countdown !== null && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40">
            <span className={`font-black ${wide ? 'text-[12rem]' : 'text-8xl'}`}>{countdown}</span>
          </div>
        )}
      </div>
      <div className={wide ? 'flex w-80 shrink-0 flex-col gap-3' : ''}>
        {wide && <p className="text-2xl font-black text-slate-300">실시간 순위</p>}
        {panel}
      </div>
    </div>
  );
}

/** 당첨 발표 꽃가루 */
export function Confetti() {
  const pieces = Array.from({ length: 60 }, (_, i) => i);
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden">
      {pieces.map((i) => (
        <span
          key={i}
          className="absolute top-0 block h-3 w-2 rounded-sm"
          style={{
            left: `${(i * 37) % 100}%`,
            background: colorOf(i),
            animation: `confetti-fall ${2.5 + ((i * 7) % 20) / 10}s linear ${((i * 13) % 30) / 10}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

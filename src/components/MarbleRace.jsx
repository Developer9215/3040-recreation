// 경품 추첨 구슬 낙하 장면. 서버가 정한 시드·출발 순서로 같은 계산을 재생한다(서버 시계 기준이라 기기끼리 맞춰진다).
// interactive: 터치로 구슬을 골라 따라가며 볼 수 있다.
// wide(공용 보드)에서는 왼쪽에 코스 전체를 보여 주는 미니맵을 둔다(탭하면 가까운 구슬을 따라감).
// remoteFocus: 진행자가 고른 카메라 대상 { focus, seq }. seq가 바뀌면 그 구슬로 카메라를 옮긴다.
// onFocusChange: 이 화면에서 직접 고른 대상을 알린다(진행자 화면 → 공용 보드 카메라 조작).
//   - 구슬이나 순위표의 이름을 탭하면 그 사람을 따라가고, 좌우로 넘기면 다음/이전 사람으로 바뀐다.
import { useEffect, useRef, useState } from 'react';
import { buildCourse, createRace, fastRate, spinnerEnds, timeline, R, SPS, W } from '../../shared/marbles.js';
import { serverNow } from '../lib/socket.js';

const colorOf = (i) => `hsl(${(i * 137.508) % 360} 85% 62%)`;
const shortName = (name) => (name.length > 4 ? name.slice(0, 4) : name);
const SWIPE_PX = 40;

/**
 * draw: 서버의 draw 상태 (seed, entrants, startAt, firstStep, endStep, count, mode, winners)
 * wide: 넓은 화면이면 순위표를 옆에, 아니면 아래에 둔다.
 */
export default function MarbleRace({ draw, wide = false, interactive = false, remoteFocus = null, onFocusChange = null }) {
  const canvasRef = useRef(null);
  const miniRef = useRef(null); // 미니맵
  const miniViewRef = useRef(null); // 미니맵 탭 위치 → 코스 좌표 변환용
  const [standings, setStandings] = useState([]);
  const [countdown, setCountdown] = useState(null);
  const [focus, setFocus] = useState(null); // 따라가는 구슬 번호 (null이면 자동)
  const focusRef = useRef(null);
  const winnersRef = useRef(null);
  const viewRef = useRef(null); // 탭 위치 → 코스 좌표 변환용 { scale, offsetX, camTop, dpr, marbles }
  const orderRef = useRef([]); // 넘기기 순서 (현재 순위표 순서)
  const { seed, entrants, startAt, firstStep, endStep, count, round } = draw;
  const last = draw.mode === 'last';

  focusRef.current = focus;
  winnersRef.current = draw.winners ? new Set(draw.winners.map((w) => w.index)) : null;

  // 새 라운드는 자동 카메라로 시작
  useEffect(() => setFocus(null), [round]);
  // 진행자가 카메라 대상을 바꾸면 따라간다
  useEffect(() => {
    if (remoteFocus && remoteFocus.seq > 0) setFocus(remoteFocus.focus);
  }, [remoteFocus?.seq]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (index) => {
    setFocus(index);
    onFocusChange?.(index);
  };

  useEffect(() => {
    if (seed === null || !entrants.length) return;
    const course = buildCourse();
    const race = createRace(seed, entrants.length, course);
    const fast = fastRate(draw.mode, firstStep);
    const tl = timeline(firstStep, endStep, fast);
    let raf = 0;
    let camTop = -34;
    let lastPanel = 0;
    let lastSig = '';
    let lastRows = '';

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ms = serverNow() - startAt;

      // 따라잡기 (새로고침으로 늦게 들어와도 한 번에 계산). 당첨이 정해진 뒤에도 20초 더 굴러가게 둔다.
      const target = Math.min(endStep + SPS * 20, tl.stepAt(ms));
      while (race.stepCount < target) race.step();
      const decided = race.stepCount >= endStep;
      const finishRank = new Map(race.finished.map((index, i) => [index, i + 1]));
      const winners = winnersRef.current;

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

      // 카메라: 고른 구슬, 아니면 먼저 도착 방식은 선두, 늦게 도착 방식은 맨 뒤 구슬
      const running = race.marbles.filter((m) => !m.done);
      let followY;
      const picked = focusRef.current !== null ? race.marbles[focusRef.current] : null;
      if (picked) followY = picked.done ? course.finishY : picked.y;
      else if (!running.length) followY = course.finishY;
      else if (last) followY = Math.min(...running.map((m) => m.y));
      else followY = race.finished.length ? course.finishY : Math.max(...running.map((m) => m.y));
      const ratio = picked || last ? 0.5 : 0.55;
      const want = ms < 0 ? -34 : Math.min(course.height + 6 - viewH, Math.max(-34, followY - viewH * ratio));
      // 구슬이 멈추고 카메라도 자리를 잡았으면, 바뀐 것이 없는 프레임은 그리지 않는다 (결과 화면을 오래 띄워도 배터리·발열 절약)
      const mini = miniRef.current;
      const sig = [
        race.stepCount,
        focusRef.current,
        winnersRef.current?.size ?? -1,
        canvas.width,
        canvas.height,
        mini?.clientWidth,
        mini?.clientHeight,
        ms < 0 ? Math.ceil(-ms / 1000) : 0,
      ].join('|');
      if (sig === lastSig && Math.abs(want - camTop) < 0.02) return;
      lastSig = sig;
      camTop += (want - camTop) * 0.12;
      viewRef.current = { scale, offsetX, camTop, dpr, marbles: race.marbles };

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
      for (const w of course.walls) {
        if (!visible(w.ay, 60) && !visible(w.by, 60)) continue;
        // 튕겨 내는 양쪽 벽은 분홍색
        ctx.strokeStyle = w.kick ? '#f472b6' : '#475569';
        ctx.lineWidth = w.kick ? 1.2 : w.r * 2;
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
      for (const s of race.spinners) {
        if (!visible(s.cy, 20)) continue;
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = s.r * 2;
        const [ax, ay, bx, by] = spinnerEnds(s);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(s.cx, s.cy, 1, 0, Math.PI * 2);
        ctx.fill();
      }
      // 빨리 감기 표시 (늦게 도착 방식에서 앞부분을 빠르게 보여 줄 때)
      if (fast > 1 && ms > 0 && race.stepCount < tl.slowFrom) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.font = `bold ${Math.round(16 * dpr)}px sans-serif`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillStyle = 'rgba(15,23,42,0.75)';
        const label = `⏩ 빨리 감기 ×${fast.toFixed(1)}`;
        const w = ctx.measureText(label).width + 20 * dpr;
        ctx.fillRect(canvas.width - w - 10 * dpr, canvas.height - 40 * dpr, w, 30 * dpr);
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText(label, canvas.width - 20 * dpr, canvas.height - 34 * dpr);
        ctx.restore();
      }
      // 모이는 문: 닫혀 있으면 빨간 문, 구슬이 모이는 중이면 안내
      for (const g of race.gates) {
        if (g.openAt !== null || !visible(g.ay, 20)) continue;
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = g.r * 2;
        ctx.beginPath();
        ctx.moveTo(g.ax, g.ay);
        ctx.lineTo(g.bx, g.by);
        ctx.stroke();
        if (g.firstArrival !== null) {
          const left = Math.max(0, (g.maxWaitSteps - (race.stepCount - g.firstArrival)) / SPS);
          ctx.font = `bold ${Math.max(3, (13 * dpr) / scale)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.lineWidth = 0.6;
          ctx.strokeStyle = 'rgba(0,0,0,0.9)';
          const text = `🚪 모이는 중… 곧 열립니다! ${left.toFixed(1)}`;
          ctx.strokeText(text, (g.ax + g.bx) / 2, g.ay + 2);
          ctx.fillStyle = '#fca5a5';
          ctx.fillText(text, (g.ax + g.bx) / 2, g.ay + 2);
        }
      }
      // 구슬 + 이름
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      // 이름 글씨는 화면이 좁아도 최소 11px로 보이게 한다
      ctx.font = `bold ${Math.max(2.4, (11 * dpr) / scale)}px sans-serif`;
      for (const m of race.marbles) {
        if (!visible(m.y)) continue;
        const e = entrants[m.i];
        const isFocus = picked === m;
        const isWinner = winners?.has(m.i);
        if (isFocus) {
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.beginPath();
          ctx.arc(m.x, m.y, R * 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = colorOf(m.i);
        ctx.beginPath();
        ctx.arc(m.x, m.y, R, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = isFocus || e.mine ? 0.7 : 0.25;
        ctx.strokeStyle = isFocus || e.mine ? '#ffffff' : 'rgba(0,0,0,0.6)';
        ctx.stroke();
        const rank = finishRank.get(m.i);
        let label = shortName(e.name);
        if (isWinner) label = `👑 ${label}`;
        else if (rank) label = last ? `통과 ${label}` : `${rank}등 ${label}`;
        else if (e.mine) label = `나 ${label}`;
        ctx.lineWidth = 0.5;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText(label, m.x, m.y - R - 0.3);
        ctx.fillStyle = isWinner || (!last && rank && rank <= count) ? '#fde047' : '#ffffff';
        ctx.fillText(label, m.x, m.y - R - 0.3);
      }

      // 미니맵: 코스 전체를 세로로 줄여서, 모든 구슬과 지금 보는 범위를 표시한다
      if (mini) {
        const mw = Math.round(mini.clientWidth * dpr);
        const mh = Math.round(mini.clientHeight * dpr);
        if (mini.width !== mw || mini.height !== mh) {
          mini.width = mw;
          mini.height = mh;
        }
        const top = -38;
        const ms = Math.min(mw / W, mh / (course.height - top));
        const mox = (mw - W * ms) / 2;
        const moy = -top * ms + (mh - (course.height - top) * ms) / 2;
        miniViewRef.current = { ms, mox, moy, dpr, marbles: race.marbles };
        const mc = mini.getContext('2d');
        mc.setTransform(1, 0, 0, 1, 0, 0);
        mc.fillStyle = '#0b1020';
        mc.fillRect(0, 0, mw, mh);
        mc.setTransform(ms, 0, 0, ms, mox, moy);
        mc.lineCap = 'round';
        for (const w of course.walls) {
          mc.strokeStyle = w.kick ? '#f472b6' : '#64748b';
          mc.lineWidth = Math.max(w.r * 2, 1.2 / ms);
          mc.beginPath();
          mc.moveTo(w.ax, w.ay);
          mc.lineTo(w.bx, w.by);
          mc.stroke();
        }
        mc.fillStyle = '#334155';
        for (const p of course.pins) mc.fillRect(p.x - 0.6, p.y - 0.6, 1.2, 1.2);
        mc.strokeStyle = '#f59e0b';
        mc.lineWidth = Math.max(1.2, 1.5 / ms);
        for (const sp of race.spinners) {
          const [ax, ay, bx, by] = spinnerEnds(sp);
          mc.beginPath();
          mc.moveTo(ax, ay);
          mc.lineTo(bx, by);
          mc.stroke();
        }
        mc.strokeStyle = '#ef4444';
        for (const g of race.gates) {
          if (g.openAt !== null) continue;
          mc.beginPath();
          mc.moveTo(g.ax, g.ay);
          mc.lineTo(g.bx, g.by);
          mc.stroke();
        }
        mc.fillStyle = '#e2e8f0';
        mc.fillRect(0, course.finishY, W, 1.2);
        // 지금 큰 화면이 보는 범위
        mc.strokeStyle = 'rgba(56,189,248,0.9)';
        mc.lineWidth = 2 / ms;
        mc.strokeRect(0.5, camTop, W - 1, viewH);
        // 구슬: 따라가는 구슬·내 구슬·당첨 구슬은 위에 크게 그린다
        const dot = Math.max(R, 2.6 / ms);
        const special = [];
        for (const m of race.marbles) {
          if (m.done) continue;
          if (picked === m || entrants[m.i].mine || winners?.has(m.i)) {
            special.push(m);
            continue;
          }
          mc.fillStyle = colorOf(m.i);
          mc.beginPath();
          mc.arc(m.x, m.y, dot, 0, Math.PI * 2);
          mc.fill();
        }
        for (const m of special) {
          mc.fillStyle = colorOf(m.i);
          mc.beginPath();
          mc.arc(m.x, m.y, dot * 1.7, 0, Math.PI * 2);
          mc.fill();
          mc.lineWidth = 1.5 / ms;
          mc.strokeStyle = picked === m ? '#38bdf8' : '#ffffff';
          mc.stroke();
        }
      }

      // 순위표 (초당 5번 갱신)
      const t = performance.now();
      if (t - lastPanel > 200) {
        lastPanel = t;
        let rows;
        if (last) {
          // 늦게 도착: 아직 안 들어온 구슬을 뒤에서부터(위험 순), 도착한 구슬은 '통과'로 뒤에
          const behind = [...running]
            .sort((a, b) => a.y - b.y)
            .map((m, i) => ({ index: m.i, label: decided ? '' : `꼴찌${i + 1}`, top: !decided && i < count }));
          const passed = race.finished.map((index) => ({ index, label: '통과', safe: true }));
          rows = [...behind, ...passed];
        } else {
          const finished = race.finished.map((index, i) => ({ index, label: `${i + 1}등`, top: i < count }));
          const rest = [...running]
            .sort((a, b) => b.y - a.y)
            .map((m, i) => ({ index: m.i, label: `${race.finished.length + i + 1}위` }));
          rows = [...finished, ...rest];
        }
        // 순위가 그대로면 다시 그리지 않는다 (React 재렌더 절약)
        const key = rows.map((r) => `${r.index}:${r.label}:${r.top ? 1 : 0}`).join(',');
        if (key !== lastRows) {
          lastRows = key;
          orderRef.current = rows.map((r) => r.index);
          setStandings(rows);
        }
        setCountdown(ms < 0 ? Math.ceil(-ms / 1000) : null);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // 같은 라운드에서는 출발 정보가 바뀌지 않으므로 라운드가 바뀔 때만 처음부터 다시 그린다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, seed, wide]);

  // ---- 터치: 탭하면 가까운 구슬 선택, 좌우로 넘기면 다음/이전 사람
  const press = useRef(null);
  const cycle = (dir) => {
    const order = orderRef.current;
    if (!order.length) return;
    const at = order.indexOf(focusRef.current);
    const next = at === -1 ? (dir > 0 ? 0 : order.length - 1) : (at + dir + order.length) % order.length;
    choose(order[next]);
  };
  const onPointerDown = (e) => {
    press.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e) => {
    if (!interactive || !press.current) return;
    const dx = e.clientX - press.current.x;
    const dy = e.clientY - press.current.y;
    press.current = null;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) return cycle(dx < 0 ? 1 : -1);
    const view = viewRef.current;
    const canvas = canvasRef.current;
    if (!view || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const wx = ((e.clientX - rect.left) * view.dpr - view.offsetX) / view.scale;
    const wy = ((e.clientY - rect.top) * view.dpr) / view.scale + view.camTop;
    let best = null;
    let bestD = (R * 4) ** 2;
    for (const m of view.marbles) {
      const d = (m.x - wx) ** 2 + (m.y - wy) ** 2;
      if (d < bestD) {
        bestD = d;
        best = m.i;
      }
    }
    if (best !== null) choose(best);
  };

  // 미니맵 탭: 탭한 곳에서 가장 가까운(아직 달리는) 구슬을 따라간다
  const onMiniTap = (e) => {
    const view = miniViewRef.current;
    const mini = miniRef.current;
    if (!interactive || !view || !mini) return;
    const rect = mini.getBoundingClientRect();
    const wx = ((e.clientX - rect.left) * view.dpr - view.mox) / view.ms;
    const wy = ((e.clientY - rect.top) * view.dpr - view.moy) / view.ms;
    let best = null;
    let bestD = Infinity;
    for (const m of view.marbles) {
      if (m.done) continue;
      const d = (m.x - wx) ** 2 + (m.y - wy) ** 2;
      if (d < bestD) {
        bestD = d;
        best = m.i;
      }
    }
    if (best !== null) choose(best);
  };

  const focused = focus !== null ? entrants[focus] : null;
  const winnerSet = winnersRef.current;
  // 발표 뒤에는 당첨자를 순위대로 맨 위에 고정한다 (늦게 도착 방식은 당첨 구슬이 발표 뒤에 결승선을 지나므로)
  const rows = draw.winners
    ? [...draw.winners.map((w) => standings.find((r) => r.index === w.index) ?? { index: w.index }), ...standings.filter((r) => !winnerSet.has(r.index))]
    : standings;
  const panel = (
    <ol className={`flex min-h-0 flex-col gap-1 overflow-y-auto ${wide ? 'text-2xl' : 'text-sm'}`}>
      {rows.slice(0, wide ? 12 : 5).map(({ index, label, top, safe }) => {
        const e = entrants[index];
        const winner = winnerSet ? winnerSet.has(index) : false;
        return (
          <li key={index}>
            <button
              type="button"
              disabled={!interactive}
              onClick={() => choose(index)}
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-1 text-left ${
                winner ? 'bg-amber-400 font-black text-slate-900' : top ? 'bg-amber-900/70' : safe ? 'bg-slate-800/50 text-slate-500' : 'bg-slate-800'
              } ${focus === index ? 'ring-2 ring-sky-400' : e?.mine ? 'ring-2 ring-white' : ''}`}
            >
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: colorOf(index) }} />
              <span className={`shrink-0 font-bold ${wide ? 'w-24' : 'w-14'}`}>{winner ? '👑 당첨' : label}</span>
              <span className="min-w-0 flex-1 truncate font-bold">{e?.name}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );

  return (
    <div className={`flex min-h-0 flex-1 gap-4 ${wide ? 'flex-row' : 'flex-col'}`}>
      {wide && (
        <div className="flex w-28 shrink-0 flex-col gap-1">
          <p className="text-center text-sm font-bold text-slate-400">전체 코스</p>
          <canvas
            ref={miniRef}
            className={`min-h-0 w-full flex-1 rounded-xl ${interactive ? 'cursor-pointer' : ''}`}
            onClick={onMiniTap}
            aria-label="전체 코스 미니맵"
          />
        </div>
      )}
      <div className={`relative min-h-0 overflow-hidden rounded-2xl ${wide ? 'flex-1' : 'h-[58vh]'}`}>
        <canvas
          ref={canvasRef}
          className={`block h-full w-full ${interactive ? 'touch-none' : ''}`}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
        />
        {countdown !== null && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40">
            <span className={`font-black ${wide ? 'text-[12rem]' : 'text-8xl'}`}>{countdown}</span>
          </div>
        )}
        {interactive && (
          <div className="absolute top-3 left-3 flex items-center gap-2">
            {focused ? (
              <>
                <span className="rounded-full bg-sky-500 px-4 py-2 text-xl font-black">🎯 {focused.name}</span>
                <button type="button" className="rounded-full bg-slate-900/80 px-4 py-2 text-xl font-bold" onClick={() => choose(null)}>
                  자동 카메라
                </button>
              </>
            ) : (
              <span className="pointer-events-none rounded-full bg-slate-900/70 px-4 py-2 text-lg text-slate-300">
                {last ? '맨 뒤 구슬을 따라가는 중' : '선두를 따라가는 중'} · 구슬을 탭하거나 좌우로 넘겨 보세요
              </span>
            )}
          </div>
        )}
      </div>
      <div className={wide ? 'flex min-h-0 w-80 shrink-0 flex-col gap-3' : ''}>
        {wide && <p className="text-2xl font-black text-slate-300">{last ? '꼴찌 경쟁 (늦게 도착 당첨)' : '실시간 순위'}</p>}
        {panel}
      </div>
    </div>
  );
}


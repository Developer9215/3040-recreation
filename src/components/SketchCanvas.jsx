// 그림 맞히기 그림판. 서버의 선 조각(sketch:draw)·전체 그림(sketch:canvas)을 받아 그리며,
// editable(그리는 사람)이면 터치로 그린 선을 바로 그리고 짧은 간격으로 서버에 보낸다.
import { useEffect, useRef } from 'react';
import { socket } from '../lib/socket.js';

export const W = 800; // 서버와 같은 좌표계 (4:3)
export const H = 600;
export const COLORS = ['#111827', '#ef4444', '#2563eb', '#16a34a', '#f59e0b', '#a855f7', '#ffffff']; // 마지막은 지우개
export const ERASER = COLORS.length - 1;
const PEN = [5, 12, 26];
const ERASE = [16, 36, 70];
const FLUSH_MS = 50;
const MAX_CHUNK = 400;

export const widthOf = (s) => (s.c === ERASER ? ERASE : PEN)[s.w];

export function drawStroke(g, s) {
  const p = s.pts;
  g.strokeStyle = COLORS[s.c];
  g.fillStyle = COLORS[s.c];
  g.lineWidth = widthOf(s);
  if (p.length === 2) {
    g.beginPath();
    g.arc(p[0], p[1], widthOf(s) / 2, 0, Math.PI * 2);
    g.fill();
    return;
  }
  g.beginPath();
  g.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
  g.stroke();
}

/**
 * turn: 지금 차례 번호(바뀌면 그림을 비우고 새로 받음)
 * editable: 그리는 사람이면 true. color·width: 펜 색 번호·굵기 번호
 */
export default function SketchCanvas({ turn, editable = false, color = 0, width = 0, className = '' }) {
  const canvasRef = useRef(null);
  const strokes = useRef([]);
  const turnRef = useRef(turn);
  const pending = useRef([]); // 아직 서버에 보내지 않은 좌표
  const current = useRef(null); // 지금 그리는 선
  const frame = useRef(0);

  const redraw = () => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const g = canvas.getContext('2d');
      const scale = canvas.width / W;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.lineCap = 'round';
      g.lineJoin = 'round';
      for (const s of strokes.current) drawStroke(g, s);
    });
  };

  // 크기 맞추기 (기기 화면 밀도 반영)
  useEffect(() => {
    const canvas = canvasRef.current;
    const fit = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(canvas.clientWidth * dpr);
      if (w && canvas.width !== w) {
        canvas.width = w;
        canvas.height = Math.round((w * H) / W);
        redraw();
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, []);

  // 차례가 바뀌면 비우고 서버에서 전체 그림을 받는다. 이후로는 조각을 이어 붙인다.
  useEffect(() => {
    turnRef.current = turn;
    strokes.current = [];
    current.current = null;
    pending.current = [];
    redraw();
    const sync = () =>
      socket.emit('sketch:sync', (res) => {
        if (res?.turn !== turnRef.current) return;
        strokes.current = res.strokes;
        redraw();
      });
    const onDraw = (d) => {
      if (d.turn !== turnRef.current) return;
      const last = strokes.current.at(-1);
      if (last?.sid === d.sid) last.pts.push(...d.pts);
      else strokes.current.push({ sid: d.sid, c: d.c, w: d.w, pts: [...d.pts] });
      redraw();
    };
    const onCanvas = (d) => {
      if (d.turn !== turnRef.current) return;
      strokes.current = d.strokes;
      current.current = null;
      redraw();
    };
    sync();
    socket.on('connect', sync);
    socket.on('sketch:draw', onDraw);
    socket.on('sketch:canvas', onCanvas);
    return () => {
      socket.off('connect', sync);
      socket.off('sketch:draw', onDraw);
      socket.off('sketch:canvas', onCanvas);
    };
  }, [turn]);

  // 그리는 사람: 모아 둔 좌표를 짧은 간격으로 보낸다
  useEffect(() => {
    if (!editable) return;
    const timer = setInterval(flushNow, FLUSH_MS);
    return () => {
      clearInterval(timer);
      flushNow();
    };
  }, [editable]);

  const point = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return [
      Math.round(Math.min(W, Math.max(0, ((e.clientX - rect.left) / rect.width) * W))),
      Math.round(Math.min(H, Math.max(0, ((e.clientY - rect.top) / rect.height) * H))),
    ];
  };

  const flushNow = () => {
    const s = current.current;
    while (s && pending.current.length) {
      socket.emit('sketch:draw', { sid: s.sid, c: s.c, w: s.w, pts: pending.current.splice(0, MAX_CHUNK) });
    }
  };

  const onDown = (e) => {
    if (!editable) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId); // 손가락이 그림판 밖으로 나가도 이어서 그린다
    } catch {
      // 일부 브라우저·이미 끝난 포인터: 캡처 없이 계속
    }
    flushNow();
    const [x, y] = point(e);
    const s = { sid: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), c: color, w: width, pts: [x, y] };
    current.current = s;
    strokes.current.push(s);
    pending.current = [x, y];
    redraw();
  };

  const onMove = (e) => {
    const s = current.current;
    if (!editable || !s) return;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const [x, y] = point(ev);
      const px = s.pts[s.pts.length - 2];
      const py = s.pts[s.pts.length - 1];
      if ((x - px) ** 2 + (y - py) ** 2 < 4) continue; // 너무 가까운 점은 생략
      s.pts.push(x, y);
      pending.current.push(x, y);
    }
    redraw();
  };

  const onUp = () => {
    if (!current.current) return;
    flushNow();
    current.current = null;
  };

  return (
    <canvas
      ref={canvasRef}
      className={`block aspect-[4/3] w-full rounded-xl bg-white ${editable ? 'cursor-crosshair touch-none' : ''} ${className}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      aria-label="그림판"
    />
  );
}

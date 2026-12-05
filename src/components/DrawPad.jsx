// 혼자 그리는 그림판 (그림 릴레이). 그림 맞히기와 달리 실시간으로 보내지 않고, 손을 뗄 때마다 전체 그림을 onChange로 넘긴다.
// StrokeView: 받은 그림을 보여 주기만 하는 그림판.
import { useEffect, useRef } from 'react';
import { W, H, drawStroke } from './SketchCanvas.jsx';

/** 캔버스 크기를 화면에 맞추고 strokes를 그리는 공통 훅 */
function useStrokeCanvas(getStrokes) {
  const canvasRef = useRef(null);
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
      for (const s of getStrokes()) drawStroke(g, s);
    });
  };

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

  return { canvasRef, redraw };
}

/** fill: 부모 칸 안에 4:3으로 꽉 차게(부모에 container-type: size 필요, 공용 보드 격자). 아니면 가로 폭에 맞춤 */
export function StrokeView({ strokes, className = '', fill = false }) {
  const ref = useRef(strokes ?? []);
  ref.current = strokes ?? [];
  const { canvasRef, redraw } = useStrokeCanvas(() => ref.current);
  useEffect(redraw, [strokes]);
  return (
    <canvas
      ref={canvasRef}
      className={`block aspect-[4/3] rounded-xl bg-white ${fill ? '' : 'w-full'} ${className}`}
      style={fill ? { width: 'min(100cqw, calc(100cqh * 4 / 3))' } : undefined}
      aria-label="그림"
    />
  );
}

/**
 * strokes: 지금 그림(부모가 가진 값) / onChange(strokes): 선 하나를 다 그릴 때마다
 * color·width: 펜 색 번호·굵기 번호 / disabled: 그리기 막기
 */
export default function DrawPad({ strokes, onChange, color = 0, width = 1, disabled = false }) {
  const local = useRef(strokes ?? []);
  const current = useRef(null);
  const { canvasRef, redraw } = useStrokeCanvas(() => local.current);

  // 부모 값이 바뀌면(되돌리기·전체 지우기·서버에서 받은 임시 저장) 따라간다. 그리는 중에는 그대로
  useEffect(() => {
    if (current.current) return;
    local.current = strokes ?? [];
    redraw();
  }, [strokes]);

  const point = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return [
      Math.round(Math.min(W, Math.max(0, ((e.clientX - rect.left) / rect.width) * W))),
      Math.round(Math.min(H, Math.max(0, ((e.clientY - rect.top) / rect.height) * H))),
    ];
  };

  const onDown = (e) => {
    if (disabled) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // 캡처 없이 계속
    }
    const s = { c: color, w: width, pts: point(e) };
    current.current = s;
    local.current = [...local.current, s];
    redraw();
  };

  const onMove = (e) => {
    const s = current.current;
    if (!s) return;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const [x, y] = point(ev);
      const px = s.pts[s.pts.length - 2];
      const py = s.pts[s.pts.length - 1];
      if ((x - px) ** 2 + (y - py) ** 2 < 9) continue;
      s.pts.push(x, y);
    }
    redraw();
  };

  const onUp = () => {
    if (!current.current) return;
    current.current = null;
    onChange?.(local.current);
  };

  return (
    <canvas
      ref={canvasRef}
      className={`block aspect-[4/3] w-full rounded-xl bg-white ${disabled ? '' : 'cursor-crosshair touch-none'}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      aria-label="그림판"
    />
  );
}

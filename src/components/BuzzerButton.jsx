// 퀴즈쇼 버저 버튼 (버저·줄줄이 말해요 공통).
// 열리기 전에도 누를 수 있게 두고(서버가 부정출발로 판정), 부정출발이면 정지 시간 동안 버튼을 가리고 남은 시간을 보여 준다.
import { useEffect, useState } from 'react';
import { socket } from '../lib/socket.js';

/** 서버가 보낸 부정출발 이벤트(event, 정지 ms)를 받아 남은 정지 시간(ms)을 돌려준다 */
export function useFoul(event) {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const onFoul = (ms) => {
      setUntil(Date.now() + Math.min(Number(ms) || 0, 5000));
      navigator.vibrate?.(300);
    };
    socket.on(event, onFoul);
    return () => socket.off(event, onFoul);
  }, [event]);

  useEffect(() => {
    if (!until) return;
    const tick = () => {
      const n = Date.now();
      setNow(n);
      if (n >= until) clearInterval(timer);
    };
    const timer = setInterval(tick, 100);
    tick();
    return () => clearInterval(timer);
  }, [until]);

  return Math.max(0, until - now);
}

/**
 * live: 지금 눌러도 되는지 / onPress: 누를 때 / foulLeft: 남은 정지 시간(ms)
 * hint: 열리기 전 안내 문구 / small: 결과 카드 아래처럼 작게 보일 때
 */
export default function BuzzerButton({ live, onPress, foulLeft = 0, hint, small = false }) {
  const fouled = foulLeft > 0;

  return (
    <div className="flex w-full flex-col items-center gap-4">
      <div className={`relative ${small ? 'w-1/2' : 'w-4/5'} ${fouled ? 'animate-[shake_0.4s_ease-in-out]' : ''}`}>
        {live && !fouled && <span className="absolute inset-[7%] animate-ping rounded-full bg-rose-500/40" />}
        <div className="buzzer-bezel relative aspect-square">
          <button
            type="button"
            aria-label="버저"
            onPointerDown={(e) => {
              e.preventDefault();
              if (!fouled) onPress();
            }}
            onContextMenu={(e) => e.preventDefault()}
            className={`buzzer-cap ${small ? 'text-xl' : 'text-4xl'} ${live && !fouled ? 'buzzer-cap-live' : 'buzzer-cap-off'}`}
          >
            {live ? 'BUZZER' : '대기'}
          </button>
          {fouled && (
            <div className="pointer-events-none absolute inset-0 flex animate-[pop-in_0.25s_ease-out] flex-col items-center justify-center rounded-full bg-slate-950/85 text-center">
              <p className={small ? 'text-3xl' : 'text-5xl'}>🚫</p>
              <p className={`font-black text-rose-400 ${small ? 'text-lg' : 'text-2xl'}`}>부정출발!</p>
              <p className={`font-mono font-black ${small ? 'text-2xl' : 'text-5xl'}`}>{(foulLeft / 1000).toFixed(1)}</p>
            </div>
          )}
        </div>
      </div>
      <p className={`text-center font-bold ${fouled ? 'text-rose-300' : live ? 'text-lg text-rose-300' : 'text-sm text-slate-400'}`}>
        {fouled ? '너무 빨랐어요! 잠시 후 다시 누를 수 있어요' : live ? '🔔 지금 누르세요!' : (hint ?? '아직이에요. 미리 누르면 2초 동안 못 눌러요')}
      </p>
    </div>
  );
}

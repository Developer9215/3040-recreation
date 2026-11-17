import { useEffect } from 'react';

// 0.1초짜리 무음 WAV
let silentUrl = null;
function getSilentUrl() {
  if (silentUrl) return silentUrl;
  const samples = 800;
  const buffer = new ArrayBuffer(44 + samples);
  const view = new DataView(buffer);
  const text = (offset, s) => [...s].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, 8000, true); // sample rate
  view.setUint32(28, 8000, true); // byte rate
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true); // 8bit
  text(36, 'data');
  view.setUint32(40, samples, true);
  new Uint8Array(buffer, 44).fill(128); // 8bit PCM의 무음
  silentUrl = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  return silentUrl;
}

/**
 * 모바일 자동 재생 제한 해제. 반드시 터치/클릭 핸들러 안에서 호출해야 한다.
 * 무음을 1회 재생해 <audio> 객체의 잠금을 풀고, src가 있으면 실제 음원을 미리 불러온다.
 * 이후에는 소켓 이벤트 등 비동기 시점에서도 audio.play()가 허용된다.
 */
export async function unlockAudio(audio, src) {
  audio.src = getSilentUrl();
  await audio.play();
  audio.pause();
  audio.preload = 'auto';
  if (!src) return; // 음원은 나중에 정해지는 경우(명탐정 게임) 잠금만 푼다.
  audio.src = src;
  audio.load();
}

/** 효과음. 파일을 불러오지 못하면 기본 비프음으로 대체한다. */
export function createSfx(src) {
  const audio = new Audio();
  let ctx = null;

  const beep = () => {
    if (!ctx) return;
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const at = ctx.currentTime + i * 0.15;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.3, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.3);
    });
  };

  return {
    async unlock() {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext && !ctx) ctx = new AudioContext();
      ctx?.resume();
      await unlockAudio(audio, src);
    },
    play() {
      if (audio.error) return beep();
      audio.currentTime = 0;
      audio.play().catch(beep);
    },
  };
}

/** 화면이 꺼지면 소켓 신호(정지 명령 등)를 못 받을 수 있어 화면 켜짐을 유지한다. */
export function useWakeLock(active) {
  useEffect(() => {
    if (!active || !navigator.wakeLock) return;
    let lock = null;
    let cancelled = false;
    const request = () =>
      navigator.wakeLock
        .request('screen')
        .then((l) => (cancelled ? l.release() : (lock = l)))
        .catch(() => {});
    const onVisible = () => document.visibilityState === 'visible' && request();
    request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      lock?.release();
    };
  }, [active]);
}

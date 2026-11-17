import { useEffect, useState } from 'react';
import { serverNow, socket, useStore } from '../lib/socket.js';
import { seconds } from '../lib/screens.js';
import { useWakeLock } from '../lib/audio.js';
import { NameGate } from '../components/NameForm.jsx';
import RankList, { Center } from '../components/RankList.jsx';

const VISIBLE_MS = 3000; // 처음 3초만 타이머를 보여 준다

const signed = (ms) => `${ms >= 0 ? '+' : '-'}${seconds(Math.abs(ms))}초`;

export default function MiniTiming() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">⏱️ 감으로 초 맞히기</h1>
      <NameGate>
        <TimingGame />
      </NameGate>
    </main>
  );
}

function TimingGame() {
  const timing = useStore('timing');
  const [now, setNow] = useState(serverNow);
  const { status, target, startAt, me } = timing ?? {};
  const running = status === 'running';

  useWakeLock(true);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(serverNow()), 50);
    return () => clearInterval(timer);
  }, [running]);

  if (!timing) return <p className="text-slate-400">서버에 연결하는 중…</p>;

  if (status === 'idle') {
    return (
      <Center>
        <p className="text-5xl">⏳</p>
        <p className="mt-4 text-xl font-bold">진행자의 시작 신호를 기다려 주세요</p>
        <p className="mt-2 text-slate-400">타이머가 가려진 뒤, 목표 시간이 됐다고 느낄 때 멈추세요.</p>
      </Center>
    );
  }

  if (status === 'ended') {
    return (
      <>
        <div className={`rounded-2xl p-6 text-center ${me?.rank === 1 ? 'bg-emerald-600' : 'bg-slate-700'}`}>
          {me ? (
            <>
              <p className="text-3xl font-black">{me.rank === 1 ? '🏆 1등!' : `${me.rank}등`}</p>
              <p className="mt-1 text-lg">
                {seconds(me.ms)}초 (목표 {target}초, {signed(me.diff)})
              </p>
            </>
          ) : (
            <p className="text-xl font-bold">멈추지 못했습니다</p>
          )}
        </div>
        <RankList
          rows={timing.results.map((r) => ({
            rank: r.rank,
            label: r.name,
            value: `${seconds(r.ms)}초 (${signed(r.diff)})`,
            highlight: r.rank === 1,
          }))}
        />
      </>
    );
  }

  if (timing.pressed) {
    return (
      <Center className="rounded-3xl bg-slate-800">
        <p className="text-5xl">✅</p>
        <p className="mt-4 text-2xl font-black">기록 완료!</p>
        <p className="mt-2 text-slate-300">결과 발표를 기다려 주세요.</p>
      </Center>
    );
  }

  const elapsed = now - startAt;
  if (elapsed < 0) {
    return (
      <Center className="rounded-3xl bg-slate-800">
        <p className="text-slate-300">목표 {target}초 — 곧 시작합니다</p>
        <p className="text-9xl font-black">{Math.ceil(-elapsed / 1000)}</p>
      </Center>
    );
  }

  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-8 text-center">
      <p className="text-lg text-slate-300">
        목표 <b className="text-2xl text-amber-300">{target}초</b>
      </p>
      <p className="font-mono text-7xl font-black">{elapsed < VISIBLE_MS ? seconds(elapsed) : '?.??'}</p>
      <button
        onPointerDown={() => socket.emit('timing:press', serverNow() - startAt)}
        className="aspect-square w-3/5 rounded-full bg-rose-500 text-4xl font-black shadow-2xl select-none active:scale-95 active:bg-rose-600"
      >
        STOP
      </button>
    </section>
  );
}

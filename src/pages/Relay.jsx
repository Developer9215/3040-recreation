import { useEffect, useRef, useState } from 'react';
import { socket, useStore } from '../lib/socket.js';
import { createSfx, useWakeLock } from '../lib/audio.js';
import { NameGate } from '../components/NameForm.jsx';
import { Center } from '../components/RankList.jsx';

export default function Relay() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">🔗 줄줄이 말해요</h1>
      <NameGate>
        <Game />
      </NameGate>
    </main>
  );
}

/** 말하는 순서 1 → … → n → … → 1. 지난 차례는 ✓, 지금 차례는 강조. size: 'sm' | 'lg' */
export function RelayChain({ order, step, size = 'sm' }) {
  const big = size === 'lg';
  return (
    <div className={`flex flex-wrap items-center justify-center ${big ? 'gap-3' : 'gap-1.5'}`}>
      {order.map((n, i) => (
        <span
          key={i}
          className={`flex items-center justify-center rounded-full font-black ${big ? 'h-24 w-24 text-5xl' : 'h-10 w-10 text-lg'} ${
            i < step
              ? 'bg-emerald-500 text-white'
              : i === step
                ? `bg-amber-400 text-slate-900 ring-amber-200 ${big ? 'scale-110 ring-8' : 'ring-4'}`
                : 'bg-slate-700 text-slate-400'
          }`}
        >
          {i < step ? '✓' : n}
        </span>
      ))}
    </div>
  );
}

function Game() {
  const relay = useStore('relay');
  const name = useStore('name');
  const [unlocked, setUnlocked] = useState(false);
  const sfx = useRef(null);
  if (!sfx.current) sfx.current = createSfx('/sounds/victory.mp3');

  useWakeLock(unlocked);

  // 우리 팀이 버저를 가져온 기기에서만 효과음
  useEffect(() => {
    const onWin = () => sfx.current.play();
    socket.on('relay:win', onWin);
    return () => socket.off('relay:win', onWin);
  }, []);

  if (!relay) return <p className="text-slate-400">서버에 연결하는 중…</p>;

  if (!relay.myTeam) {
    return (
      <Center>
        <p className="text-5xl">🙋</p>
        <p className="mt-4 text-xl font-bold">팀 대항 게임이에요</p>
        <p className="mt-2 text-slate-400">홈 화면에서 내 팀을 입력하거나, 진행자에게 팀을 정해 달라고 해 주세요.</p>
      </Center>
    );
  }

  if (!unlocked) {
    const unlock = async () => {
      await sfx.current.unlock().catch(() => {});
      setUnlocked(true);
    };
    return (
      <Center className="gap-4">
        <p className="text-slate-300">
          <b>{name}</b> 님 ({relay.myTeam}), 아래 버튼을 눌러 참가해 주세요.
        </p>
        <button className="btn-primary w-full py-6 text-xl" onClick={unlock}>
          🔊 참가하기 / 소리 활성화
        </button>
      </Center>
    );
  }

  const { status, question, current, myTeam, lastFail, winner } = relay;

  return (
    <>
      {question && (
        <section className="rounded-2xl bg-indigo-700 p-4 text-center">
          <p className="text-xs text-indigo-200">{question.corner}</p>
          <p className="mt-1 text-2xl font-black break-keep">{question.text}</p>
        </section>
      )}

      {status === 'idle' && (
        <Center>
          <p className="text-5xl">🔗</p>
          <p className="mt-4 text-xl font-bold">진행자가 문제를 내면 버저가 열려요</p>
          <p className="mt-2 text-sm text-slate-400">팀원 수가 4명이면 1-2-3-4-3-2-1 순서로 이어 말하면 성공!</p>
        </Center>
      )}

      {status === 'open' && (
        <section className="flex flex-1 flex-col items-center justify-center gap-5">
          {lastFail && <p className="font-bold text-rose-300">땡! {lastFail === myTeam ? '우리 팀' : lastFail} — 먼저 누르는 팀이 다시 도전!</p>}
          <button
            onPointerDown={() => socket.emit('relay:press')}
            className={`aspect-square w-4/5 rounded-full text-4xl font-black shadow-2xl transition select-none ${
              'bg-rose-500 text-white active:scale-95 active:bg-rose-600'
            }`}
          >
            BUZZER
          </button>
          <p className="text-slate-300">{myTeam}, 지금 누르세요!</p>
        </section>
      )}

      {status === 'relay' && (
        <section className={`flex flex-col gap-4 rounded-2xl p-5 text-center ${current.team === myTeam ? 'bg-emerald-700' : 'bg-slate-800'}`}>
          <p className="text-2xl font-black">{current.team === myTeam ? '🔥 우리 팀 차례!' : `${current.team} 도전 중`}</p>
          <p className="text-sm text-slate-200">{current.presser}님이 버저를 눌렀어요</p>
          <RelayChain order={current.order} step={current.step} />
          <p className="text-lg font-bold">지금 {current.order[current.step]}번 차례</p>
        </section>
      )}

      {status === 'done' && (
        <section className={`flex flex-1 flex-col items-center justify-center rounded-3xl p-6 text-center ${winner === myTeam ? 'bg-emerald-600' : 'bg-slate-700'}`}>
          {winner ? (
            <>
              <p className="text-6xl">{winner === myTeam ? '🏆' : '👏'}</p>
              <p className="mt-4 text-3xl font-black">{winner === myTeam ? '우리 팀 성공!' : `${winner} 성공!`}</p>
              {relay.awarded !== null && <p className="mt-2 text-lg font-bold">+{relay.awarded}점</p>}
            </>
          ) : (
            <>
              <p className="text-6xl">😅</p>
              <p className="mt-4 text-2xl font-black">이번 문제는 성공한 팀이 없어요</p>
            </>
          )}
          <p className="mt-4 text-sm text-slate-200">다음 문제를 기다려 주세요.</p>
        </section>
      )}
    </>
  );
}

import { useLayoutEffect, useRef } from 'react';
import { socket, useStore } from '../lib/socket.js';
import { seconds } from '../lib/screens.js';
import { useWakeLock } from '../lib/audio.js';
import { NameGate } from '../components/NameForm.jsx';
import RankList, { Center } from '../components/RankList.jsx';

export default function MiniReaction() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">⚡ 반응속도 대결</h1>
      <NameGate>
        <ReactionGame />
      </NameGate>
    </main>
  );
}

function ReactionGame() {
  const reaction = useStore('reaction');
  const { status, round, me } = reaction ?? {};
  const goAt = useRef(null); // 초록색 신호를 받은 시각(기기 기준)
  const prevStatus = useRef(null);

  useWakeLock(true);

  // 대기 화면을 보고 있다가 신호를 받은 경우에만 기기에서 반응 시간을 잰다.
  useLayoutEffect(() => {
    goAt.current = status === 'go' && prevStatus.current === 'waiting' ? performance.now() : null;
    prevStatus.current = status;
  }, [status, round]);

  if (!reaction) return <p className="text-slate-400">서버에 연결하는 중…</p>;

  if (status === 'idle') {
    return (
      <Center>
        <p className="text-5xl">⏳</p>
        <p className="mt-4 text-xl font-bold">진행자의 시작 신호를 기다려 주세요</p>
        <p className="mt-2 text-slate-400">화면이 초록색으로 바뀌면 최대한 빨리 터치!</p>
      </Center>
    );
  }

  if (status === 'ended') {
    return (
      <>
        <div className={`rounded-2xl p-6 text-center ${me?.rank === 1 ? 'bg-emerald-600' : 'bg-slate-700'}`}>
          {!me ? (
            <p className="text-xl font-bold">시간 안에 누르지 못했습니다</p>
          ) : me.falseStart ? (
            <p className="text-2xl font-black">실격 (너무 빨리 눌렀어요)</p>
          ) : (
            <>
              <p className="text-3xl font-black">{me.rank === 1 ? '🏆 1등!' : `${me.rank}등`}</p>
              <p className="mt-1 text-lg">{seconds(me.ms)}초</p>
            </>
          )}
        </div>
        <RankList
          rows={reaction.results.map((r) => ({
            rank: r.rank,
            label: r.name,
            value: r.falseStart ? '실격' : `${seconds(r.ms)}초`,
            highlight: r.rank === 1,
            dim: r.falseStart,
          }))}
        />
      </>
    );
  }

  if (me) {
    return (
      <Center className="rounded-3xl bg-slate-800">
        {me.falseStart ? (
          <>
            <p className="text-5xl">🙅</p>
            <p className="mt-4 text-2xl font-black">너무 빨랐어요! 실격</p>
          </>
        ) : (
          <>
            <p className="text-6xl font-black">{seconds(me.ms)}초</p>
            <p className="mt-2 text-slate-300">결과를 기다려 주세요…</p>
          </>
        )}
      </Center>
    );
  }

  const go = status === 'go';
  const press = () => socket.emit('reaction:press', goAt.current === null ? null : performance.now() - goAt.current);

  return (
    <section
      onPointerDown={press}
      className={`flex flex-1 touch-none flex-col items-center justify-center rounded-3xl text-center select-none ${
        go ? 'bg-emerald-500' : 'bg-rose-600'
      }`}
    >
      <p className="text-5xl font-black">{go ? '지금 터치!' : '기다리세요…'}</p>
      {!go && <p className="mt-3 text-lg">초록색이 되면 터치 (미리 누르면 실격)</p>}
    </section>
  );
}

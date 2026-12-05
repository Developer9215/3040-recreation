import { useEffect, useRef, useState } from 'react';
import { socket, useStore } from '../lib/socket.js';
import { createSfx } from '../lib/audio.js';
import { NameGate } from '../components/NameForm.jsx';
import { Center } from '../components/RankList.jsx';
import BuzzerButton, { useFoul } from '../components/BuzzerButton.jsx';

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

function Game() {
  const relay = useStore('relay');
  const name = useStore('name');
  const [unlocked, setUnlocked] = useState(false);
  const sfx = useRef(null);
  if (!sfx.current) sfx.current = createSfx('/sounds/victory.mp3');
  const foulLeft = useFoul('relay:foul');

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
  const press = () => socket.emit('relay:press');

  return (
    <>
      {question && (
        <section className="rounded-2xl bg-indigo-700 p-4 text-center">
          <p className="text-xs text-indigo-200">{question.corner}</p>
          <p className="mt-1 text-2xl font-black break-keep">{question.text}</p>
        </section>
      )}

      {status === 'idle' && (
        <section className="rounded-2xl bg-slate-800 p-4 text-center">
          <p className="text-lg font-bold">🔗 진행자가 문제를 내면 버저가 열려요</p>
          <p className="mt-1 text-sm text-slate-400">팀 대표 한 명이 버저를 눌러 주세요. 팀원 수가 4명이면 1-2-3-4-3-2-1 순서로 이어 말하면 성공!</p>
        </section>
      )}

      {status === 'open' && lastFail && (
        <p className="text-center font-bold text-rose-300">땡! {lastFail === myTeam ? '우리 팀' : lastFail} — 먼저 누르는 팀이 다시 도전!</p>
      )}

      {status === 'relay' && (
        <section className={`flex flex-col gap-2 rounded-2xl p-5 text-center ${current.team === myTeam ? 'bg-emerald-700' : 'bg-slate-800'}`}>
          <p className="text-2xl font-black">{current.team === myTeam ? '🔥 우리 팀 차례!' : `${current.team} 도전 중`}</p>
          <p className="text-sm text-slate-200">{current.presser}님이 버저를 눌렀어요</p>
          <p className="text-lg font-bold">{current.team === myTeam ? '순서대로 이어 말해 주세요!' : '진행자가 듣고 판정해요'}</p>
        </section>
      )}

      {status === 'done' && (
        <section className={`flex flex-col items-center justify-center rounded-3xl p-6 text-center ${winner === myTeam ? 'bg-emerald-600' : 'bg-slate-700'}`}>
          {winner ? (
            <>
              <p className="text-6xl">{winner === myTeam ? '🏆' : '👏'}</p>
              <p className="mt-4 text-3xl font-black">{winner === myTeam ? '우리 팀 성공!' : `${winner} 성공!`}</p>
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

      <section className="flex flex-1 flex-col items-center justify-center">
        <BuzzerButton
          live={status === 'open'}
          small={status === 'relay' || status === 'done'}
          foulLeft={foulLeft}
          onPress={press}
          hint={
            status === 'relay'
              ? '땡! 이 나오면 버저가 다시 열려요. 미리 누르면 2초 동안 못 눌러요'
              : '문제가 나오면 버저가 열려요. 미리 누르면 2초 동안 못 눌러요'
          }
        />
      </section>
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import { socket, useStore } from '../lib/socket.js';
import { createSfx } from '../lib/audio.js';
import { NameGate } from '../components/NameForm.jsx';
import BuzzerButton, { useFoul } from '../components/BuzzerButton.jsx';

export default function Buzzer() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">🔔 버저</h1>
      <NameGate>
        <Question />
        <BuzzerGame />
      </NameGate>
    </main>
  );
}

/** 스피드 퀴즈 문제 (진행자가 냈을 때만). 정답은 진행자가 공개해야 보인다 */
function Question() {
  const q = useStore('buzzer')?.question;
  if (!q) return null;
  return (
    <section className="rounded-2xl bg-indigo-700 p-4 text-center">
      <p className="text-xs text-indigo-200">⚡ 스피드 퀴즈 · {q.corner}</p>
      <p className="mt-1 text-2xl font-black break-keep">{q.text}</p>
      {q.answer && <p className="mt-2 text-xl font-black text-amber-300">💡 {q.answer}</p>}
    </section>
  );
}

function BuzzerGame() {
  const buzzer = useStore('buzzer');
  const name = useStore('name');
  const [unlocked, setUnlocked] = useState(false);
  const sfx = useRef(null);
  if (!sfx.current) sfx.current = createSfx('/sounds/victory.mp3');
  const foulLeft = useFoul('buzzer:foul');

  // 서버가 1등으로 판정한 기기에서만 효과음 재생
  useEffect(() => {
    const onWin = () => sfx.current.play();
    socket.on('buzzer:win', onWin);
    return () => socket.off('buzzer:win', onWin);
  }, []);

  if (!unlocked) {
    const unlock = async () => {
      // 효과음 파일이 없어도 비프음으로 대체되므로 실패해도 입장시킨다.
      await sfx.current.unlock().catch(() => {});
      setUnlocked(true);
    };
    return (
      <section className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <p className="text-slate-300">
          <b>{name}</b> 님, 아래 버튼을 눌러 참가해 주세요.
        </p>
        <button className="btn-primary w-full py-6 text-xl" onClick={unlock}>
          🔊 참가하기 / 소리 활성화
        </button>
      </section>
    );
  }

  if (!buzzer) return <p className="text-slate-400">서버에 연결하는 중…</p>;

  const { status, me, presses } = buzzer;

  if (me?.rank === 1) {
    return (
      <Result className="bg-emerald-600">
        <p className="text-6xl">🏆</p>
        <p className="mt-4 text-3xl font-black">1등 당첨!</p>
        <p className="mt-2 text-xl font-bold">정답을 외치세요!</p>
      </Result>
    );
  }

  if (me) {
    return (
      <Result className="bg-slate-700">
        <p className="text-3xl font-black">아쉽습니다!</p>
        <p className="mt-2 text-lg">
          ({me.rank}등 / 1등과 +{(me.diffMs / 1000).toFixed(2)}초 차이)
        </p>
      </Result>
    );
  }

  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-6">
      <BuzzerButton
        live={status === 'ready'}
        foulLeft={foulLeft}
        onPress={() => socket.emit('buzzer:press')}
        hint={
          status === 'closed'
            ? `${presses[0]?.name ?? '다른 참가자'} 님이 먼저 눌렀어요. 다음 버저를 기다려 주세요`
            : '진행자가 버저를 열면 눌러요. 미리 누르면 2초 동안 못 눌러요'
        }
      />
    </section>
  );
}

function Result({ className, children }) {
  return (
    <section className={`flex flex-1 flex-col items-center justify-center rounded-3xl p-6 text-center ${className}`}>
      {children}
    </section>
  );
}

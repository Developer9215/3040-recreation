// 참가자 폰의 경품 추첨 화면. 구슬 장면은 공용 보드에서 보고, 폰에는 '추첨 중'과 결과만 보여 준다.
import { useEffect, useState } from 'react';
import { serverNow, useStore } from '../lib/socket.js';
import { NameGate } from '../components/NameForm.jsx';
import { Confetti } from '../components/MarbleRace.jsx';
import { Center } from '../components/RankList.jsx';

export default function Draw() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">🎁 경품 추첨</h1>
      <NameGate>
        <DrawGame />
      </NameGate>
    </main>
  );
}

const modeText = (mode, count) => (mode === 'last' ? `늦게 도착한 ${count}명 당첨` : `먼저 도착한 ${count}명 당첨`);

function DrawGame() {
  const draw = useStore('draw');
  if (!draw) return <p className="text-slate-400">서버에 연결하는 중…</p>;

  if (draw.status === 'idle') {
    return (
      <>
        <Center className="py-8">
          <p className="text-6xl">🎁</p>
          <p className="mt-4 text-xl font-bold">추첨을 기다리는 중이에요</p>
          <p className="mt-2 text-sm text-slate-400">
            추첨이 시작되면 내 이름이 적힌 구슬이 떨어집니다. {draw.nextMode === 'last' ? '늦게 도착하면' : '먼저 도착하면'} 당첨!
          </p>
        </Center>
        <Prizes prizes={draw.prizes} />
        <History history={draw.history} />
      </>
    );
  }

  const inRace = draw.entrants.some((e) => e.mine);
  if (draw.status === 'rolling') return <Rolling draw={draw} inRace={inRace} />;
  return (
    <>
      <Result draw={draw} inRace={inRace} />
      <History history={draw.history} />
    </>
  );
}

/** 추첨 중: 앞의 공용 화면을 보도록 안내 */
function Rolling({ draw, inRace }) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const timer = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(timer);
  }, []);
  const countdown = draw.startAt > now ? Math.ceil((draw.startAt - now) / 1000) : null;

  return (
    <Center className="gap-4">
      <p className="text-2xl font-black text-amber-300">{draw.prize}</p>
      <p className="text-slate-400">
        {draw.entrants.length}명 중 {modeText(draw.mode, draw.count)}
      </p>
      {countdown ? (
        <p className="text-8xl font-black">{countdown}</p>
      ) : (
        <p className="animate-bounce text-7xl">🎲</p>
      )}
      <p className="text-3xl font-black">추첨 중…</p>
      <p className="text-lg text-slate-300">앞의 화면에서 구슬을 지켜봐 주세요!</p>
      <p className={`rounded-xl px-4 py-2 text-sm ${inRace ? 'bg-indigo-700' : 'bg-slate-800 text-slate-400'}`}>
        {inRace ? '내 구슬도 굴러가고 있어요 🤞' : '이번 추첨 대상이 아니에요'}
      </p>
    </Center>
  );
}

/** 결과: 내가 당첨이면 축하 화면 */
function Result({ draw, inRace }) {
  const mine = draw.winners.find((w) => w.mine);
  const many = draw.winners.length > 1;

  if (mine) {
    return (
      <>
        <Confetti />
        <section
          className="flex flex-col items-center gap-3 rounded-3xl bg-amber-400 p-8 text-center text-slate-900"
          style={{ animation: 'pop-in 0.7s ease-out' }}
        >
          <p className="text-6xl">🎉</p>
          <p className="text-3xl font-black">축하합니다!</p>
          <p className="text-xl font-bold">{draw.prize}에 당첨되었어요!</p>
          {many && <p className="rounded-full bg-slate-900/15 px-4 py-1 font-bold">{draw.winners.length}명 중 {mine.rank}번째 당첨</p>}
          <p className="text-sm">진행자에게 경품을 받아 가세요 🎁</p>
        </section>
        {many && <WinnerList winners={draw.winners} />}
      </>
    );
  }

  return (
    <>
      <section className="rounded-3xl bg-slate-800 p-6 text-center" style={{ animation: 'pop-in 0.6s ease-out' }}>
        <p className="text-sm text-slate-400">{draw.prize} 당첨자</p>
        {draw.winners.map((w) => (
          <p key={w.rank} className="mt-2 text-4xl font-black text-amber-300">
            {many && <span className="text-2xl">{w.rank}. </span>}
            {w.name}
          </p>
        ))}
        <p className="mt-4 text-slate-300">{inRace ? '아쉽지만 다음 기회에! 🍀' : '축하해 주세요! 👏'}</p>
      </section>
    </>
  );
}

function WinnerList({ winners }) {
  return (
    <section className="card flex flex-col gap-1">
      <h2 className="font-bold">이번 당첨자</h2>
      {winners.map((w) => (
        <p key={w.rank} className={w.mine ? 'font-black text-amber-300' : ''}>
          {w.rank}. {w.name}
          {w.mine && ' (나)'}
        </p>
      ))}
    </section>
  );
}

function Prizes({ prizes }) {
  if (!prizes.length) return null;
  return (
    <section className="card flex flex-col gap-1">
      <h2 className="font-bold">경품 목록</h2>
      {prizes.map((p, i) => (
        <p key={i} className={p.done ? 'text-slate-500 line-through' : ''}>
          {p.name} <span className="text-sm text-slate-400">({p.count}명)</span>
        </p>
      ))}
    </section>
  );
}

function History({ history }) {
  if (!history.length) return null;
  return (
    <section className="card flex flex-col gap-2">
      <h2 className="font-bold">당첨 기록</h2>
      {history.map((h, i) => (
        <div key={i} className="rounded-lg bg-slate-900 p-2">
          <p className="text-sm text-slate-400">{h.prize}</p>
          <p className="font-bold">
            {h.winners.map((w, j) => (
              <span key={j} className={w.mine ? 'text-amber-300' : ''}>
                {j > 0 && ', '}
                {w.name}
                {w.mine && ' (나)'}
              </span>
            ))}
          </p>
        </div>
      ))}
    </section>
  );
}

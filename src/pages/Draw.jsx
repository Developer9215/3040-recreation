import { useStore } from '../lib/socket.js';
import { useWakeLock } from '../lib/audio.js';
import { NameGate } from '../components/NameForm.jsx';
import MarbleRace, { Confetti } from '../components/MarbleRace.jsx';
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

function DrawGame() {
  const draw = useStore('draw');
  useWakeLock(draw?.status === 'rolling');
  if (!draw) return <p className="text-slate-400">서버에 연결하는 중…</p>;

  if (draw.status === 'idle') {
    return (
      <>
        <Center className="py-8">
          <p className="text-6xl">🎁</p>
          <p className="mt-4 text-xl font-bold">추첨을 기다리는 중이에요</p>
          <p className="mt-2 text-sm text-slate-400">추첨이 시작되면 내 이름이 적힌 구슬이 떨어집니다. 먼저 도착하면 당첨!</p>
        </Center>
        <Prizes prizes={draw.prizes} />
        <History history={draw.history} />
      </>
    );
  }

  const inRace = draw.entrants.some((e) => e.mine);
  const myWin = draw.winners?.find((w) => w.mine);
  return (
    <>
      <section className="text-center">
        <p className="text-2xl font-black text-amber-300">{draw.prize}</p>
        <p className="text-sm text-slate-400">
          {draw.entrants.length}명 중 {draw.count}명 당첨 · {inRace ? '흰 테두리가 내 구슬이에요' : '이번 추첨 대상이 아니에요'}
        </p>
      </section>
      {draw.winners && <Winners winners={draw.winners} mine={!!myWin} />}
      {myWin && <Confetti />}
      <MarbleRace draw={draw} />
    </>
  );
}

function Winners({ winners, mine }) {
  return (
    <section
      className={`rounded-2xl p-5 text-center ${mine ? 'bg-amber-400 text-slate-900' : 'bg-emerald-700'}`}
      style={{ animation: 'pop-in 0.6s ease-out' }}
    >
      <p className="text-lg font-bold">{mine ? '🎉 축하합니다! 당첨!' : '🎉 당첨자'}</p>
      {winners.map((w) => (
        <p key={w.rank} className="mt-1 text-3xl font-black">
          {winners.length > 1 && `${w.rank}. `}
          {w.name}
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

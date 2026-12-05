import { socket, useStore } from '../../lib/socket.js';

const STATUS = {
  locked: ['🔒 잠금 상태', 'text-slate-400'],
  ready: ['🟢 버저 활성화됨 — 입력 대기 중', 'text-emerald-400'],
  closed: ['⏹ 라운드 종료', 'text-amber-300'],
};

export default function BuzzerAdmin() {
  const buzzer = useStore('buzzer');
  if (!buzzer) return null;
  const { status, presses, round } = buzzer;
  const [label, color] = STATUS[status];

  return (
    <>
      <section className="grid grid-cols-2 gap-3">
        <button className="btn bg-emerald-600 py-6 text-lg" onClick={() => socket.emit('buzzer:open')}>
          ▶ 버저 활성화 (라운드 시작)
        </button>
        <button className="btn-danger py-6 text-lg" onClick={() => socket.emit('buzzer:reset')}>
          🔒 버저 잠금 / 리셋
        </button>
      </section>
      <p className={`text-center font-bold ${color}`}>
        {round > 0 && `${round}라운드 · `}
        {label}
      </p>
      {buzzer.fouls?.length > 0 && <p className="text-center text-sm font-bold text-rose-300">🚫 부정출발(2초 정지): {buzzer.fouls.join(', ')}</p>}

      <section className="card flex flex-col gap-2">
        <h2 className="font-bold">선착순 기록 (최초 입력 후 2초간)</h2>
        {presses.length === 0 && <p className="text-sm text-slate-400">아직 입력이 없습니다.</p>}
        <ol className="flex flex-col gap-1">
          {presses.map((p) => (
            <li
              key={p.rank}
              className={`flex items-center gap-3 rounded-lg p-3 ${p.rank === 1 ? 'bg-emerald-700 text-xl' : 'bg-slate-900'}`}
            >
              <span className="w-10 font-black">{p.rank}등</span>
              <span className="flex-1 truncate font-bold">{p.name}</span>
              <span className="font-mono text-sm">{p.rank === 1 ? '기준' : `+${p.diffMs}ms`}</span>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

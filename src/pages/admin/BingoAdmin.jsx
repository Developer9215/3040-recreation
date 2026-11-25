import { socket, useStore } from '../../lib/socket.js';
import ScoreHint from './ScoreHint.jsx';

const RANGES = [25, 50, 100];
const TARGETS = [1, 2, 3, 4, 5];

const formatTime = (at) => {
  const d = new Date(at);
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
};

export default function BingoAdmin() {
  const bingo = useStore('bingo');
  if (!bingo) return null;
  const { target, max = 25, called, shouts, players = [] } = bingo;
  const numbers = Array.from({ length: max }, (_, i) => i + 1);
  const wide = max > 25;
  const changeMax = (next) => {
    if (next === max) return;
    const started = called.length > 0 || players.length > 0;
    const message = `숫자 범위를 1~${next}(으)로 바꾸면 새 게임이 시작됩니다. 부른 숫자와 참가자 빙고판이 모두 초기화됩니다. 계속할까요?`;
    if (started && !window.confirm(message)) return;
    socket.emit('bingo:setMax', next);
  };
  const firstAt = shouts[0]?.at;

  return (
    <>
      <section className="card flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-bold">목표 빙고 수</h2>
          <button
            className="text-xs text-slate-400 underline"
            onClick={() =>
              window.confirm('새 게임을 시작할까요? 부른 숫자, 외침 기록, 참가자 빙고판이 모두 초기화됩니다.') &&
              socket.emit('bingo:newGame')
            }
          >
            새 게임 시작
          </button>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {TARGETS.map((n) => (
            <button
              key={n}
              className={`btn ${target === n ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`}
              onClick={() => socket.emit('bingo:setTarget', n)}
            >
              {n}줄
            </button>
          ))}
        </div>
      </section>

      <section className="card flex flex-col gap-3">
        <h2 className="font-bold">숫자 범위</h2>
        <div className="grid grid-cols-3 gap-2">
          {RANGES.map((r) => (
            <button
              key={r}
              className={`btn ${max === r ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`}
              onClick={() => changeMax(r)}
            >
              1~{r}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-400">
          범위를 바꾸면 새 게임으로 시작됩니다. 참가자가 빙고판을 만들기 전에 정해 주세요.
        </p>
      </section>

      <section className="card flex flex-col gap-3">
        <h2 className="font-bold">
          숫자 컨트롤러 <span className="text-sm font-normal text-slate-400">({called.length}/{max})</span>
        </h2>
        <div className={`grid ${wide ? 'grid-cols-10 gap-1' : 'grid-cols-5 gap-2'}`}>
          {numbers.map((n) => (
            <button
              key={n}
              className={`btn ${wide ? 'px-0 py-2 text-sm' : 'py-4 text-xl'} ${called.includes(n) ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`}
              onClick={() => socket.emit('bingo:toggle', n)}
            >
              {n}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-400">최근 부른 순서: {called.length ? called.join(', ') : '-'}</p>
      </section>

      <section className="card flex flex-col gap-2">
        <h2 className="font-bold">🎉 빙고 외침 현황판 (선착순)</h2>
        {shouts.length === 0 && <p className="text-sm text-slate-400">아직 외친 사람이 없습니다.</p>}
        <ol className="flex flex-col gap-1">
          {shouts.map((s, i) => (
            <li key={i} className={`flex items-center gap-3 rounded-lg p-2 ${i === 0 ? 'bg-emerald-700' : 'bg-slate-900'}`}>
              <span className="w-10 font-black">{i + 1}등</span>
              <span className="flex-1 truncate font-bold">{s.name}</span>
              <span className="font-mono text-sm">
                {formatTime(s.at)}
                {i > 0 && ` (+${s.at - firstAt}ms)`}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <ScoreHint show={shouts.length > 0} />

      <section className="card flex flex-col gap-2">
        <h2 className="font-bold">
          참가자 <span className="text-sm font-normal text-slate-400">(빙고판 확정 {players.length}명)</span>
        </h2>
        <ul className="grid grid-cols-2 gap-1 text-sm sm:grid-cols-3">
          {players.map((p) => (
            <li key={p.id} className="flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2">
              <span className={`flex-1 truncate ${p.connected ? '' : 'text-slate-500 line-through'}`}>{p.name}</span>
              <span className={p.lines >= target ? 'font-bold text-emerald-400' : 'text-slate-400'}>{p.lines}줄</span>
              <button
                className="text-xs text-slate-400 underline"
                onClick={() =>
                  window.confirm(`${p.name} 님의 빙고판과 외침 기록을 초기화할까요? 빙고판을 새로 만들어야 합니다.`) &&
                  socket.emit('bingo:resetPlayer', p.id)
                }
              >
                초기화
              </button>
            </li>
          ))}
        </ul>
        <p className="text-xs text-slate-500">초기화하면 해당 참가자만 빙고판을 다시 만들 수 있습니다.</p>
      </section>
    </>
  );
}

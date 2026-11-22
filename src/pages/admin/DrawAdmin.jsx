import { useState } from 'react';
import { socket, useStore } from '../../lib/socket.js';
import MarbleRace from '../../components/MarbleRace.jsx';

export default function DrawAdmin() {
  const draw = useStore('draw');
  const [error, setError] = useState('');
  if (!draw) return null;

  const ack = (res) => setError(res?.ok ? '' : (res?.error ?? ''));
  const start = (input) => {
    setError('');
    // 시작되면 모든 참가자 폰을 추첨 화면으로 보낸다
    socket.emit('draw:start', input, (res) => {
      ack(res);
      if (res?.ok) socket.emit('nav:go', '/draw');
    });
  };
  const rolling = draw.status === 'rolling';
  const eligible = draw.pool.filter((e) => e.eligible).length;

  return (
    <>
      {error && <p className="rounded-xl bg-rose-900/60 p-3 text-sm text-rose-100">{error}</p>}
      {draw.status !== 'idle' && <Current draw={draw} />}
      <ModePicker mode={draw.nextMode} disabled={rolling} />
      <PrizeList draw={draw} eligible={eligible} onStart={start} />
      <QuickDraw disabled={rolling} eligible={eligible} onStart={start} />
      <Pool draw={draw} eligible={eligible} />
      <History history={draw.history} />
    </>
  );
}

/** 공용 보드 카메라를 진행자가 고른다 */
function BoardCamera({ draw }) {
  const focus = draw.camera?.focus ?? null;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-bold">📺 공용 보드 카메라 — 위 화면에서 구슬을 탭·좌우로 넘기거나 이름을 누르세요</p>
      <div className="flex flex-wrap gap-2">
        <button
          className={`rounded-lg px-3 py-1 text-sm font-bold ${focus === null ? 'bg-sky-400 text-slate-900' : 'bg-slate-700'}`}
          onClick={() => socket.emit('draw:camera', null)}
        >
          자동
        </button>
        {draw.entrants.map((e, i) => (
          <button
            key={i}
            className={`rounded-lg px-3 py-1 text-sm ${focus === i ? 'bg-sky-400 font-bold text-slate-900' : 'bg-slate-700'}`}
            onClick={() => socket.emit('draw:camera', i)}
          >
            {e.name}
          </button>
        ))}
      </div>
    </div>
  );
}

const MODES = [
  { id: 'first', label: '🏁 먼저 도착 당첨', desc: '먼저 결승선에 들어온 순서대로 당첨됩니다.' },
  { id: 'last', label: '🐢 늦게 도착 당첨', desc: '가장 늦게 들어온 사람이 당첨! 꼴찌 경쟁이 펼쳐집니다(가장 마지막이 1순위).' },
];

function ModePicker({ mode, disabled }) {
  return (
    <section className="card flex flex-col gap-2">
      <h2 className="font-bold">당첨 방식</h2>
      <div className="grid grid-cols-2 gap-2">
        {MODES.map((m) => (
          <button
            key={m.id}
            className={`btn ${mode === m.id ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`}
            disabled={disabled}
            onClick={() => socket.emit('draw:mode', m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-400">{MODES.find((m) => m.id === mode)?.desc} 다음 추첨부터 적용됩니다.</p>
    </section>
  );
}

/** 진행 중 / 발표된 추첨 */
function Current({ draw }) {
  const rolling = draw.status === 'rolling';
  return (
    <section className="card flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">
          {rolling ? '🟢 추첨 중' : '🎉 발표됨'} · {draw.prize} ({draw.entrants.length}명 중 {draw.mode === 'last' ? '늦게' : '먼저'} 도착 {draw.count}명)
        </h2>
        {rolling ? (
          <button className="text-xs text-slate-400 underline" onClick={() => socket.emit('draw:skip')}>
            연출 건너뛰고 바로 발표
          </button>
        ) : (
          <button className="btn-ghost px-3 py-1 text-sm" onClick={() => socket.emit('draw:close')}>
            추첨 화면 닫기
          </button>
        )}
      </div>
      {draw.winners && (
        <p className="rounded-lg bg-amber-400 p-3 text-center text-xl font-black text-slate-900">
          당첨: {draw.winners.map((w) => w.name).join(', ')}
        </p>
      )}
      <MarbleRace draw={draw} interactive remoteFocus={draw.camera} onFocusChange={(i) => socket.emit('draw:camera', i)} />
      <BoardCamera draw={draw} />
      <p className="text-xs text-slate-400">
        공용 보드에서 같은 장면이 재생되고(구슬을 탭하거나 넘겨 원하는 사람을 따라가며 볼 수 있음), 참가자 폰에는 '추첨 중'만 표시되다가 끝나면 결과가 뜹니다. 결과는 서버가 미리 계산해 두었지만 진행자 화면에도 발표 전까지는 보이지 않습니다.
      </p>
    </section>
  );
}

function PrizeList({ draw, eligible, onStart }) {
  const [name, setName] = useState('');
  const [count, setCount] = useState(1);
  const rolling = draw.status === 'rolling';
  const next = draw.prizes.find((p) => !p.done);

  return (
    <section className="card flex flex-col gap-3">
      <h2 className="font-bold">
        경품 목록 <span className="text-sm font-normal text-slate-400">(위에서부터 차례로 추첨)</span>
      </h2>
      {next && (
        <button className="btn bg-emerald-600 py-4 text-lg" disabled={rolling || eligible < 2} onClick={() => onStart({ prizeId: next.id })}>
          ▶ 다음 추첨: {next.name} ({next.count}명)
        </button>
      )}
      <ol className="flex flex-col gap-2">
        {draw.prizes.map((p, i) => (
          <li key={p.id} className={`flex flex-wrap items-center gap-2 rounded-lg bg-slate-900 p-3 ${p.done ? 'opacity-50' : ''}`}>
            <span className="font-bold">
              {p.done && '✓ '}
              {p.name}
            </span>
            <span className="text-sm text-slate-400">{p.count}명</span>
            <span className="ml-auto flex items-center gap-3 text-sm">
              <button className="font-bold text-emerald-300 underline disabled:opacity-40" disabled={rolling} onClick={() => onStart({ prizeId: p.id })}>
                ▶ 추첨
              </button>
              <button disabled={i === 0} className="disabled:opacity-30" onClick={() => socket.emit('draw:prizeMove', p.id, -1)}>
                ▲
              </button>
              <button
                disabled={i === draw.prizes.length - 1}
                className="disabled:opacity-30"
                onClick={() => socket.emit('draw:prizeMove', p.id, 1)}
              >
                ▼
              </button>
              <button className="text-rose-300 underline" onClick={() => window.confirm(`'${p.name}'을(를) 목록에서 지울까요?`) && socket.emit('draw:prizeRemove', p.id)}>
                삭제
              </button>
            </span>
          </li>
        ))}
      </ol>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          socket.emit('draw:prizeAdd', { name, count });
          setName('');
        }}
      >
        <input className="input min-w-0 flex-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="경품 이름 (예: 3등 커피 쿠폰)" maxLength={30} />
        <select className="input w-20" value={count} onChange={(e) => setCount(Number(e.target.value))}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n}명
            </option>
          ))}
        </select>
        <button className="btn-ghost px-3" disabled={!name.trim()}>
          추가
        </button>
      </form>
      <p className="text-xs text-slate-400">한 번 굴릴 때 당첨 인원만큼 먼저 도착한 순서대로 당첨됩니다. 작은 경품부터 위에 두면 긴장감이 올라갑니다.</p>
    </section>
  );
}

/** 경품 목록 없이 바로 추첨 */
function QuickDraw({ disabled, eligible, onStart }) {
  const [name, setName] = useState('');
  const [count, setCount] = useState(1);
  return (
    <section className="card flex flex-col gap-3">
      <h2 className="font-bold">바로 추첨</h2>
      <div className="flex gap-2">
        <input className="input min-w-0 flex-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="제목 (선택, 예: 깜짝 선물)" maxLength={30} />
        <select className="input w-20" value={count} onChange={(e) => setCount(Number(e.target.value))}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n}명
            </option>
          ))}
        </select>
      </div>
      <button className="btn bg-emerald-700" disabled={disabled || eligible < 2} onClick={() => onStart({ name, count })}>
        ▶ 추첨 시작 ({eligible}명 중 {count}명)
      </button>
    </section>
  );
}

/** 추첨 대상 */
function Pool({ draw, eligible }) {
  const [name, setName] = useState('');
  return (
    <section className="card flex flex-col gap-3">
      <h2 className="font-bold">
        추첨 대상 <span className="text-sm font-normal text-slate-400">(현재 {eligible}명)</span>
      </h2>
      <label className="flex items-center gap-2 font-bold">
        <input
          type="checkbox"
          className="h-5 w-5 accent-amber-400"
          checked={draw.excludeWinners}
          onChange={(e) => socket.emit('draw:excludeWinners', e.target.checked)}
        />
        이미 당첨된 사람은 제외
      </label>
      <div className="flex flex-wrap gap-2">
        {draw.pool.map((e) => (
          <button
            key={e.key}
            onClick={() => socket.emit('draw:toggle', e.key)}
            className={`flex items-center gap-1 rounded-lg px-3 py-1 text-sm ${e.eligible ? 'bg-slate-700' : 'bg-slate-900 text-slate-500 line-through'}`}
          >
            {e.excluded ? '☐' : '☑'} {e.name}
            {e.won && ' 🎁'}
            {!e.auto && ' ✍'}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-400">
        누르면 대상에서 빼거나 다시 넣습니다. 🎁 이미 당첨, ✍ 직접 추가한 이름. 이름을 등록한 참가자는 자동으로 들어갑니다.
      </p>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          socket.emit('draw:addName', name);
          setName('');
        }}
      >
        <input className="input min-w-0 flex-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="폰이 없는 사람 이름 추가" maxLength={20} />
        <button className="btn-ghost px-3" disabled={!name.trim()}>
          추가
        </button>
      </form>
      {draw.manual.length > 0 && (
        <div className="flex flex-wrap gap-2 text-sm">
          {draw.manual.map((m) => (
            <span key={m.id} className="rounded-lg bg-slate-900 px-2 py-1">
              ✍ {m.name}{' '}
              <button className="text-rose-300" onClick={() => socket.emit('draw:removeName', m.id)} aria-label="삭제">
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

function History({ history }) {
  if (!history.length) return null;
  return (
    <section className="card flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">당첨 기록</h2>
        <button className="text-xs text-slate-400 underline" onClick={() => window.confirm('당첨 기록을 모두 지울까요? (경품 목록의 완료 표시도 사라집니다)') && socket.emit('draw:clearHistory')}>
          전체 지우기
        </button>
      </div>
      {history.map((h) => (
        <div key={h.id} className="rounded-lg bg-slate-900 p-3">
          <p className="text-sm text-slate-400">{h.prize}</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {h.winners.map((w) => (
              <span key={w.key} className="rounded-lg bg-amber-400/20 px-2 py-1 font-bold text-amber-200">
                {w.name}{' '}
                <button
                  className="text-xs text-rose-300 underline"
                  onClick={() => window.confirm(`${w.name}님의 당첨을 취소할까요? 다시 추첨 대상이 됩니다.`) && socket.emit('draw:unwin', h.id, w.key)}
                >
                  당첨 취소
                </button>
              </span>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

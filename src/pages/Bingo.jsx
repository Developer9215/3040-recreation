import { useEffect, useRef, useState } from 'react';
import { socket, useStore } from '../lib/socket.js';
import { NameGate } from '../components/NameForm.jsx';

const DRAFT_KEY = 'bingo:draft';
const EMPTY = Array(25).fill(0);
const DIAL_PITCH = 50; // 다이얼 숫자 하나의 폭(44px) + 간격(6px)

function loadDraft() {
  try {
    return JSON.parse(localStorage.getItem(DRAFT_KEY)) ?? {};
  } catch {
    return {};
  }
}

export default function Bingo() {
  const bingo = useStore('bingo');

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">🔢 디지털 빙고</h1>
      <NameGate>
        {!bingo ? (
          <p className="text-slate-400">서버에 연결하는 중…</p>
        ) : bingo.myBoard ? (
          <Play bingo={bingo} />
        ) : (
          <Setup key={bingo.gameId} gameId={bingo.gameId} max={bingo.max ?? 25} />
        )}
      </NameGate>
    </main>
  );
}

/** 다이얼에서 from부터 dir 방향으로 아직 쓰지 않은 숫자를 찾는다(끝에서 처음으로 이어짐). */
function findFree(used, max, from, dir = 1) {
  for (let k = 0; k < max; k++) {
    const n = ((((from - 1 + dir * k) % max) + max) % max) + 1;
    if (!used.has(n)) return n;
  }
  return null;
}

/**
 * 빙고판 만들기: 상단 다이얼을 밀어 돌리거나 화살표로 숫자를 맞추고 빈 칸을 누르면 그 숫자가 들어간다.
 * 채워진 칸을 다시 누르면 숫자를 회수한다. 작성 중인 판은 localStorage에 보관.
 */
function Setup({ gameId, max }) {
  const [draft, setDraft] = useState(loadDraft);
  const [error, setError] = useState('');
  // 이전 게임에서 작성하던 판은 버린다.
  const cells = draft.gameId === gameId && draft.cells?.length === 25 ? draft.cells : EMPTY;
  const used = new Set(cells.filter(Boolean));
  const filled = used.size;
  const done = filled === 25;
  const [selected, setSelected] = useState(() => findFree(used, max, 1));
  const strip = useRef(null);
  const taken = !done && used.has(selected); // 다이얼이 이미 쓴 숫자에 멈춰 있음

  // 다이얼 가운데에 놓인 숫자 (숫자 하나의 폭 + 간격 = DIAL_PITCH)
  const centered = (el) => Math.min(max, Math.max(1, Math.round(el.scrollLeft / DIAL_PITCH) + 1));

  // 화살표·숫자 터치·자동 이동으로 바뀐 숫자를 다이얼 가운데로 가져온다.
  // 손으로 돌려서 바뀐 경우에는 이미 가운데에 있으므로 건드리지 않는다.
  useEffect(() => {
    const el = strip.current;
    if (el && selected && centered(el) !== selected) el.scrollTo({ left: (selected - 1) * DIAL_PITCH });
  }, [selected]);

  // 다이얼을 좌우로 밀어 돌리면 가운데에 온 숫자가 선택된다.
  const onDialScroll = (e) => {
    if (!done) setSelected(centered(e.currentTarget));
  };

  const update = (next) => {
    const value = { gameId, cells: next };
    setDraft(value);
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(value));
    } catch {
      // 저장 실패 시에도 화면 상태로 계속 진행
    }
  };

  const tapCell = (i) => {
    if (cells[i]) {
      // 회수: 꺼낸 숫자를 다이얼에 맞춰 다른 칸에 바로 옮길 수 있게 한다.
      setSelected(cells[i]);
      update(cells.map((n, idx) => (idx === i ? 0 : n)));
      return;
    }
    if (!selected || used.has(selected)) return;
    update(cells.map((n, idx) => (idx === i ? selected : n)));
    setSelected(findFree(new Set([...used, selected]), max, selected + 1));
  };

  const step = (dir) => setSelected(findFree(used, max, (selected ?? (dir > 0 ? max : 1)) + dir, dir));

  // 아직 쓰지 않은 숫자 중에서 남은 칸을 무작위로 채운다.
  const fillRandom = () => {
    const rest = [];
    for (let n = 1; n <= max; n++) if (!used.has(n)) rest.push(n);
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    update(cells.map((n) => n || rest.pop()));
  };

  const reset = () => {
    update(EMPTY);
    setSelected(1);
  };

  const confirm = () => {
    setError('');
    socket.emit('bingo:board', cells, gameId, (res) => {
      if (!res.ok) setError(res.error);
    });
  };

  return (
    <>
      <div className="sticky top-0 z-10 -mx-4 flex flex-col gap-2 bg-slate-900 px-4 py-2">
        <div className="flex items-center justify-between gap-3">
          <button className="btn-ghost px-5 text-xl" disabled={done} onClick={() => step(-1)} aria-label="이전 숫자">
            ◀
          </button>
          <div className="text-center">
            <p className="text-xs text-slate-400">다음에 넣을 숫자 (1~{max})</p>
            <p className={`text-4xl font-black ${taken ? 'text-slate-500 line-through' : 'text-amber-300'}`}>
              {done ? '완성' : (selected ?? '-')}
            </p>
          </div>
          <button className="btn-ghost px-5 text-xl" disabled={done} onClick={() => step(1)} aria-label="다음 숫자">
            ▶
          </button>
        </div>
        <div
          ref={strip}
          onScroll={onDialScroll}
          className="flex snap-x snap-mandatory gap-[6px] overflow-x-auto px-[calc(50%-22px)] pb-1"
          style={{ scrollbarWidth: 'none' }}
        >
          {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              disabled={done || used.has(n)}
              onClick={() => setSelected(n)}
              className={`h-11 w-[44px] shrink-0 snap-center rounded-lg font-bold ${
                n === selected && !done
                  ? taken
                    ? 'bg-slate-800 text-slate-500 line-through ring-2 ring-slate-500 ring-inset'
                    : 'bg-amber-400 text-slate-900'
                  : used.has(n)
                    ? 'bg-slate-800 text-slate-600 line-through'
                    : 'bg-slate-700'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm text-slate-300">
        다이얼을 좌우로 밀어 돌리거나 ◀ ▶로 숫자를 맞추고 빈 칸을 누르세요. 채운 칸을 다시 누르면 숫자를 회수합니다. ({filled}/25)
      </p>
      {error && <p className="rounded-xl bg-rose-900/60 p-3 text-sm text-rose-100">{error}</p>}
      <div className="grid grid-cols-5 gap-1.5">
        {cells.map((n, i) => (
          <button
            key={i}
            onClick={() => tapCell(i)}
            className={`aspect-square rounded-lg text-xl font-bold ${
              n ? 'bg-slate-700' : 'border-2 border-dashed border-slate-600 text-slate-500'
            }`}
          >
            {n || ''}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <button className="btn-ghost" disabled={!filled} onClick={reset}>
          초기화
        </button>
        <button className="btn-ghost" disabled={done} onClick={fillRandom}>
          랜덤 자동 채우기
        </button>
      </div>
      <button className="btn-primary py-4 text-lg" disabled={!done} onClick={confirm}>
        빙고판 확정하기
      </button>
      <p className="text-center text-xs text-slate-500">확정한 뒤에는 빙고판을 바꿀 수 없습니다.</p>
    </>
  );
}

/** 게임 진행: 진행자가 부른 숫자가 자동으로 체크되고, 목표 줄 수를 채우면 외치기 버튼이 켜진다. */
function Play({ bingo }) {
  const { myBoard, called, target, myLines, myShoutRank } = bingo;
  const calledSet = new Set(called);
  const reached = myLines >= target;

  return (
    <>
      <div className="flex items-center justify-between text-sm">
        <span>
          목표 <b className="text-lg text-amber-300">{target}줄</b>
        </span>
        <span>
          현재 <b className="text-lg text-emerald-300">{myLines}줄</b>
        </span>
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {myBoard.map((n) => (
          <div
            key={n}
            className={`flex aspect-square items-center justify-center rounded-lg text-xl font-bold transition-colors ${
              calledSet.has(n) ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'
            }`}
          >
            {n}
          </div>
        ))}
      </div>

      <div className="mt-auto">
        {myShoutRank ? (
          <div className="rounded-2xl bg-emerald-700 p-6 text-center">
            <p className="text-2xl font-black">🎉 {myShoutRank}번째로 외쳤습니다!</p>
            <p className="mt-1 text-emerald-100">진행자의 확인을 기다려 주세요.</p>
          </div>
        ) : (
          <button
            className="btn w-full bg-amber-400 py-8 text-3xl font-black text-slate-900"
            disabled={!reached}
            onClick={() => socket.emit('bingo:shout')}
          >
            🎉 빙고 외치기!
          </button>
        )}
      </div>
    </>
  );
}

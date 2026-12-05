// 그림 릴레이 (참가자 폰): 이번 차례에 받은 제시어·그림·글을 보고 그리거나 적는다. 끝나면 공개되는 스케치북을 함께 본다.
import { useEffect, useRef, useState } from 'react';
import { socket, useStore } from '../lib/socket.js';
import { NameGate } from '../components/NameForm.jsx';
import DrawPad, { StrokeView } from '../components/DrawPad.jsx';
import { COLORS, ERASER } from '../components/SketchCanvas.jsx';
import ChainBook from '../components/ChainBook.jsx';
import { alertDialog, confirmDialog } from '../components/Dialog.jsx';
import { useNow } from './Sketch.jsx';

const SAVE_MS = 700; // 임시 저장 간격

export default function Chain() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3 p-4">
      <header className="sketch-cover px-4 pt-6 pb-3 text-center">
        <p className="text-xs font-bold tracking-widest text-amber-900/70">DRAW · WRITE · PASS</p>
        <h1 className="text-2xl font-black text-slate-900">🖍️ 그림 릴레이</h1>
      </header>
      <NameGate>
        <Game />
      </NameGate>
    </main>
  );
}

function Game() {
  const game = useStore('chain');
  if (!game) return <p className="text-slate-400">서버에 연결하는 중…</p>;
  const { status, me } = game;

  if (status === 'idle') {
    return (
      <section className="card flex flex-col items-center gap-2 text-center">
        <p className="text-5xl">📒✏️</p>
        <p className="text-lg font-bold">진행자가 시작하면 팀원마다 스케치북을 받아요</p>
        <p className="text-sm text-slate-400">
          내 제시어를 그림 → 옆 사람이 보고 글로 → 다음 사람이 다시 그림 … 팀 안에서 스케치북이 돌아요. 이 화면을 켜 두세요!
        </p>
      </section>
    );
  }
  if (status === 'reveal') {
    return (
      <>
        <p className="rounded-xl bg-amber-400 p-2 text-center font-bold text-slate-900">👀 스케치북 공개 중! 앞 화면도 함께 봐요</p>
        <ChainBook reveal={game.reveal} round={game.round} />
      </>
    );
  }
  // 진행 중
  if (!me) return <p className="card text-center text-slate-300">이번 판은 시작한 뒤에 들어와서 참가하지 않았어요. 다음 판에 함께해요!</p>;
  return (
    <>
      <StepBar game={game} />
      {me.task ? (
        <Task key={`${game.round}-${me.task.step}`} game={game} task={me.task} />
      ) : (
        <section className="card text-center">
          <p className="text-4xl">🙌</p>
          <p className="mt-1 font-bold">{me.finished ? '우리 팀 스케치북은 다 돌았어요!' : '잠시만요…'}</p>
          <p className="text-sm text-slate-400">다른 팀이 끝날 때까지 기다려 주세요.</p>
        </section>
      )}
    </>
  );
}

/** 차례·남은 시간 */
function StepBar({ game }) {
  const now = useNow(true, 250);
  const left = Math.max(0, Math.ceil((game.deadline - now) / 1000));
  const total = (game.kind === 'draw' ? game.settings.drawSec : game.settings.writeSec) * 1000;
  const ratio = Math.min(1, Math.max(0, (game.deadline - now) / total));
  return (
    <section className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <p className="font-bold">
          {game.step + 1}/{game.steps}번째 · {game.kind === 'draw' ? '✏️ 그리기' : '📝 적기'}
        </p>
        <p className={`font-mono text-2xl font-black ${left <= 10 ? 'animate-pulse text-rose-400' : 'text-amber-300'}`}>{left}초</p>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <div className={`h-full ${left <= 10 ? 'bg-rose-500' : 'bg-amber-400'}`} style={{ width: `${ratio * 100}%` }} />
      </div>
    </section>
  );
}

/** 이번 차례 할 일: 받은 것 보기 + 그리기/적기 */
function Task({ game, task }) {
  const [data, setData] = useState(null); // { prompt, draft }
  const [error, setError] = useState('');
  const now = useNow(true, 250);
  const timeUp = now >= game.deadline;

  useEffect(() => {
    const load = () =>
      socket.emit('chain:task', (res) => {
        if (res?.ok && res.step === task.step) setData(res);
      });
    load();
    socket.on('connect', load);
    return () => socket.off('connect', load);
  }, [task.step]);

  if (!data) return <p className="text-center text-slate-400">스케치북을 받는 중…</p>;
  const { prompt } = data;

  return (
    <>
      <section className="sketch-page p-3 text-slate-900">
        {prompt.kind === 'word' && (
          <>
            <p className="text-sm font-bold text-slate-500">🤫 나만 보는 제시어 — 이걸 그려 주세요</p>
            <p className="text-center text-4xl font-black text-rose-600">{prompt.text}</p>
          </>
        )}
        {prompt.kind === 'write' && (
          <>
            <p className="text-sm font-bold text-slate-500">📝 {task.from}님이 적은 글 — 이걸 그려 주세요</p>
            <p className="text-center text-3xl font-black text-indigo-700">{prompt.text || '(적지 못했어요 · 자유롭게 그려 주세요)'}</p>
          </>
        )}
        {prompt.kind === 'draw' && (
          <>
            <p className="mb-1 text-sm font-bold text-slate-500">✏️ {task.from}님의 그림 — 무엇일까요?</p>
            {prompt.strokes.length ? <StrokeView strokes={prompt.strokes} className="ring-1 ring-slate-300" /> : <p className="py-6 text-center text-slate-400">(그리지 못했어요 · 상상해서 적어 주세요)</p>}
          </>
        )}
      </section>
      {task.kind === 'draw' ? (
        <DrawTask task={task} draft={data.draft} timeUp={timeUp} setError={setError} />
      ) : (
        <WriteTask task={task} draft={data.draft} timeUp={timeUp} setError={setError} />
      )}
      {error && <p className="text-center text-sm text-rose-300">{error}</p>}
      {timeUp && <p className="text-center font-bold text-amber-300">⏰ 시간 끝! 다음 사람에게 넘기는 중…</p>}
    </>
  );
}

/** 임시 저장: 바뀔 때마다 잠깐 모았다가 보내고, 시간이 끝나는 순간 한 번 더 보낸다 */
function useSaver(step, timeUp, setError) {
  const latest = useRef(null);
  const timer = useRef(null);
  const send = (extra = {}) => {
    clearTimeout(timer.current);
    timer.current = null;
    return new Promise((resolve) =>
      socket.timeout(5000).emit('chain:save', { step, ...latest.current, ...extra }, (err, res) => {
        if (err || !res?.ok) setError(res?.error ?? (err ? '저장하지 못했어요. 연결을 확인해 주세요.' : ''));
        else setError('');
        resolve(!err && res?.ok);
      }),
    );
  };
  const queue = (content) => {
    latest.current = content;
    clearTimeout(timer.current);
    timer.current = setTimeout(send, SAVE_MS);
  };
  useEffect(() => {
    if (timeUp && latest.current) send();
  }, [timeUp]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { queue, send, latest };
}

function DrawTask({ task, draft, timeUp, setError }) {
  const [strokes, setStrokes] = useState(draft.strokes ?? []);
  const [color, setColor] = useState(0);
  const [width, setWidth] = useState(1);
  const { queue, send, latest } = useSaver(task.step, timeUp, setError);
  const locked = task.done || timeUp;

  const change = (next) => {
    setStrokes(next);
    queue({ strokes: next });
  };
  const clear = async () => {
    if (await confirmDialog('그린 그림을 모두 지울까요?', { ok: '모두 지우기', danger: true })) change([]);
  };
  const done = async (value) => {
    if (value && !strokes.length && !(await confirmDialog('아무것도 그리지 않았어요. 이대로 넘길까요?', { ok: '넘기기' }))) return;
    latest.current = { strokes };
    send({ done: value });
  };

  return (
    <>
      <div className={locked ? 'opacity-80' : ''}>
        <DrawPad strokes={strokes} onChange={change} color={color} width={width} disabled={locked} />
      </div>
      {!locked && (
        <>
          <div className="flex items-center gap-2">
            {COLORS.map((c, i) => (
              <button
                key={c}
                aria-label={i === ERASER ? '지우개' : `색 ${i + 1}`}
                onClick={() => setColor(i)}
                className={`flex h-9 flex-1 items-center justify-center rounded-lg border-2 border-slate-500 text-lg ${color === i ? 'ring-4 ring-sky-400' : ''}`}
                style={{ background: i === ERASER ? '#334155' : c }}
              >
                {i === ERASER && '🧽'}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            {[0, 1, 2].map((w) => (
              <button key={w} onClick={() => setWidth(w)} className={`flex h-10 flex-1 items-center justify-center rounded-lg bg-slate-800 ${width === w ? 'ring-2 ring-sky-400' : ''}`} aria-label={`굵기 ${w + 1}`}>
                <span className="rounded-full bg-slate-100" style={{ width: [6, 12, 22][w], height: [6, 12, 22][w] }} />
              </button>
            ))}
            <button className="btn-ghost h-10 flex-1 px-1 py-0 text-sm whitespace-nowrap" disabled={!strokes.length} onClick={() => change(strokes.slice(0, -1))}>
              ↶ 되돌리기
            </button>
            <button className="btn-ghost h-10 flex-1 px-1 py-0 text-sm whitespace-nowrap" disabled={!strokes.length} onClick={clear}>
              🗑 전체
            </button>
          </div>
        </>
      )}
      <DoneButton task={task} timeUp={timeUp} onDone={done} label="✅ 다 그렸어요" />
      {!locked && <p className="text-center text-xs text-slate-400">글자·숫자는 쓰면 안 돼요! 시간이 끝나면 그린 데까지 넘어가요.</p>}
    </>
  );
}

function WriteTask({ task, draft, timeUp, setError }) {
  const [text, setText] = useState(draft.text ?? '');
  const { queue, send, latest } = useSaver(task.step, timeUp, setError);
  const locked = task.done || timeUp;
  const done = async (value) => {
    if (value && !text.trim()) return alertDialog('무엇인지 적어 주세요.');
    latest.current = { text };
    send({ done: value });
  };
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          done(true);
        }}
      >
        <input
          className="input w-full py-4 text-center text-2xl font-bold"
          value={text}
          maxLength={30}
          disabled={locked}
          placeholder="무엇일까요? 예: 눈사람"
          onChange={(e) => {
            setText(e.target.value);
            queue({ text: e.target.value });
          }}
        />
      </form>
      <DoneButton task={task} timeUp={timeUp} onDone={done} label="✅ 다 적었어요" />
    </>
  );
}

function DoneButton({ task, timeUp, onDone, label }) {
  if (timeUp) return null;
  if (task.done) {
    return (
      <div className="flex items-center gap-2">
        <p className="flex-1 rounded-xl bg-emerald-700 p-3 text-center font-bold">👍 완료! 팀원을 기다리는 중</p>
        <button className="btn bg-slate-700 px-3" onClick={() => onDone(false)}>
          고치기
        </button>
      </div>
    );
  }
  return (
    <button className="btn-primary py-4 text-lg" onClick={() => onDone(true)}>
      {label}
    </button>
  );
}

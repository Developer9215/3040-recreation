import { useState } from 'react';
import { socket, useStore } from '../../lib/socket.js';
import { RelayChain } from '../Relay.jsx';

const STATUS = {
  idle: ['문제 대기 중', 'text-slate-400'],
  open: ['🟢 버저 열림 — 먼저 누르는 팀이 도전', 'text-emerald-400'],
  relay: ['🔗 도전 중', 'text-amber-300'],
  done: ['⏹ 이 문제 끝', 'text-slate-300'],
};
const POINT_PRESETS = [1, 2, 3, 5];

export default function RelayAdmin() {
  const relay = useStore('relay');
  const [error, setError] = useState('');
  if (!relay) return null;
  const ack = (res) => setError(res?.ok ? '' : (res?.error ?? ''));
  const ask = (input) => socket.emit('relay:ask', input, ack);
  const [label, color] = STATUS[relay.status];

  return (
    <>
      <p className={`text-center font-bold ${color}`}>
        {relay.round > 0 && `${relay.round}번째 문제 · `}
        {label}
      </p>
      {error && <p className="rounded-xl bg-rose-900/60 p-3 text-sm text-rose-100">{error}</p>}

      {relay.question && <Live relay={relay} />}

      <Teams teams={relay.teams} />
      <QuestionList relay={relay} onAsk={ask} />
    </>
  );
}

function Live({ relay }) {
  const { status, question, current, lastFail } = relay;
  return (
    <section className="card flex flex-col gap-3">
      <div>
        <p className="text-xs text-slate-400">{question.corner}</p>
        <p className="text-xl font-black">{question.text}</p>
      </div>
      {/* 문제가 바뀌면(round) 체크 표시를 새로 시작 */}
      {question.answer && <Answers key={relay.round} answer={question.answer} />}
      {status === 'open' && lastFail && <p className="text-sm text-rose-300">방금 땡!: {lastFail} — 버저가 다시 열렸습니다 (모든 팀 가능)</p>}

      {status === 'open' && (
        <>
          <p className="rounded-xl bg-emerald-900/60 p-4 text-center text-lg font-bold">버저를 기다리는 중…</p>
          <button className="btn-ghost" onClick={() => window.confirm('성공한 팀 없이 이 문제를 끝낼까요?') && socket.emit('relay:close')}>
            ■ 이 문제 끝내기
          </button>
        </>
      )}

      {status === 'relay' && (
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="text-2xl font-black text-amber-300">{current.team}</p>
            <p className="text-sm text-slate-400">버저: {current.presser}</p>
          </div>
          <RelayChain order={current.order} step={current.step} />
          <p className="text-center text-lg font-bold">
            지금 {current.order[current.step]}번 차례 · {current.step}/{current.order.length}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button className="btn bg-emerald-600 py-6 text-2xl" onClick={() => socket.emit('relay:ok')}>
              ⭕ 정답
            </button>
            <button className="btn bg-rose-600 py-6 text-2xl" onClick={() => socket.emit('relay:fail')}>
              ❌ 땡!
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <button className="rounded-lg bg-slate-700 px-3 py-2" disabled={current.step === 0} onClick={() => socket.emit('relay:back')}>
              ↶ 한 칸 되돌리기
            </button>
            <span className="ml-auto text-slate-400">팀 인원</span>
            <button className="rounded-lg bg-slate-700 px-3 py-2" onClick={() => socket.emit('relay:size', -1)}>
              −
            </button>
            <span className="font-bold">{(current.order.length + 1) / 2}명</span>
            <button className="rounded-lg bg-slate-700 px-3 py-2" onClick={() => socket.emit('relay:size', 1)}>
              +
            </button>
          </div>
          <p className="text-xs text-slate-400">
            팀 인원은 버저를 누른 순간 접속해 있던 팀원 수입니다. 실제 인원과 다르면 ± 로 맞춰 주세요. 실수로 누른 팀이면{' '}
            <button className="underline" onClick={() => socket.emit('relay:reopen')}>
              버저 다시 열기
            </button>
            .
          </p>
        </>
      )}

      {status === 'done' && <Done relay={relay} />}
    </section>
  );
}

/** "베드로, 안드레, 요한" → ['베드로', '안드레', '요한'] */
const splitAnswers = (answer) =>
  answer
    .split(/[,，、/]/)
    .map((s) => s.trim())
    .filter(Boolean);

/** 진행자만 보는 모범 답안. 누르면 '나온 답'으로 표시해 중복 답을 바로 알아볼 수 있다. */
function Answers({ answer }) {
  const items = splitAnswers(answer);
  const [said, setSaid] = useState(() => new Set());
  const toggle = (i) =>
    setSaid((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  return (
    <div className="flex flex-col gap-2 rounded-xl bg-slate-900 p-3">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>🔒 모범 답안 (진행자만 보임){items.length > 1 && ` · ${items.length}개`}</span>
        {said.size > 0 && (
          <button className="underline" onClick={() => setSaid(new Set())}>
            나온 답 {said.size}개 · 표시 지우기
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {items.map((a, i) => (
          <button
            key={i}
            onClick={() => toggle(i)}
            className={`rounded-lg px-2.5 py-1.5 text-sm font-bold active:scale-95 ${
              said.has(i) ? 'bg-emerald-800 text-emerald-200' : 'bg-slate-700 text-amber-200'
            }`}
          >
            {said.has(i) && '✓ '}
            {a}
          </button>
        ))}
      </div>
      {items.length > 1 && <p className="text-xs text-slate-500">참가자가 말한 답을 누르면 표시됩니다. 같은 답이 또 나오면 땡!</p>}
    </div>
  );
}

function Done({ relay }) {
  const { winner, awarded } = relay;
  const [points, setPoints] = useState(3);
  if (!winner) return <p className="rounded-xl bg-slate-900 p-4 text-center text-lg font-bold">성공한 팀 없이 끝났습니다.</p>;

  const give = () => {
    socket.emit('score:add', 'team', winner, points, '줄줄이 말해요');
    socket.emit('relay:awarded', points);
  };

  return (
    <>
      <p className="rounded-xl bg-emerald-700 p-4 text-center text-2xl font-black">🏆 {winner} 성공!</p>
      {awarded !== null ? (
        <p className="text-center font-bold text-emerald-300">✓ 점수판에 {winner} +{awarded}점 반영함</p>
      ) : (
        <>
          <div className="flex items-center gap-2">
            {POINT_PRESETS.map((n) => (
              <button
                key={n}
                className={`btn flex-1 px-1 ${points === n ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`}
                onClick={() => setPoints(n)}
              >
                {n}점
              </button>
            ))}
          </div>
          <button className="btn-primary py-4 text-lg" onClick={give}>
            🏅 {winner}에 +{points}점 주기
          </button>
        </>
      )}
      {awarded === null && (
        <button className="text-sm text-slate-400 underline" onClick={() => socket.emit('relay:back')}>
          ↶ 성공 취소 (마지막 정답 되돌리기)
        </button>
      )}
    </>
  );
}

function Teams({ teams }) {
  return (
    <section className="card flex flex-col gap-2">
      <h2 className="font-bold">접속한 팀</h2>
      {teams.length < 2 && <p className="text-sm text-rose-300">팀이 2개 이상 접속해 있어야 합니다. 점수판 탭에서 참가자 팀을 정해 주세요.</p>}
      <div className="flex flex-wrap gap-2">
        {teams.map((t) => (
          <span key={t.name} className="rounded-lg bg-slate-700 px-3 py-1 text-sm">
            {t.name} <span className="text-slate-400">{t.size}명 · {t.size * 2 - 1}번</span>
          </span>
        ))}
      </div>
    </section>
  );
}

function QuestionList({ relay, onAsk }) {
  const [text, setText] = useState('');
  const busy = relay.status === 'open' || relay.status === 'relay';
  const corners = [];
  for (const q of relay.questions ?? []) {
    let group = corners.find((c) => c.name === q.corner);
    if (!group) corners.push((group = { name: q.corner, items: [] }));
    group.items.push(q);
  }
  const confirmAsk = (input) => (!busy || window.confirm('진행 중인 문제를 끝내고 새 문제를 낼까요?')) && onAsk(input);

  return (
    <section className="card flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">문제 내기</h2>
        <button className="text-xs text-slate-400 underline" onClick={() => socket.emit('relay:clearPlayed')}>
          진행 표시 지우기
        </button>
      </div>
      {corners.length === 0 && <p className="text-sm text-slate-400">content/quiz.txt에 문제가 없습니다.</p>}
      {corners.map((c) => (
        <div key={c.name} className="flex flex-col gap-1">
          <h3 className="text-sm font-bold text-slate-400">{c.name}</h3>
          {c.items.map((q) => (
            <button
              key={q.id}
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-left ${relay.question?.id === q.id ? 'bg-indigo-700' : q.played ? 'bg-slate-900 text-slate-500' : 'bg-slate-700'}`}
              onClick={() => confirmAsk({ id: q.id })}
            >
              <span className="min-w-0 flex-1">
                {q.text}
                {q.answer && <span className="block truncate text-xs text-slate-400">답: {q.answer}</span>}
              </span>
              {q.played && <span className="shrink-0 text-xs">✓ 진행함</span>}
            </button>
          ))}
        </div>
      ))}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) {
            confirmAsk({ text });
            setText('');
          }
        }}
      >
        <input className="input min-w-0 flex-1 py-2" value={text} onChange={(e) => setText(e.target.value)} placeholder="즉석 문제 직접 입력" maxLength={120} />
        <button className="btn-primary shrink-0" disabled={!text.trim()}>
          내기
        </button>
      </form>
      <p className="text-xs text-slate-400">문제를 누르면 바로 보드와 폰에 나오고 버저가 열립니다. 문제 파일: content/quiz.txt</p>
    </section>
  );
}

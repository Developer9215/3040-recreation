// 버저 진행: 그냥 버저로 쓰거나(열기·잠금), 스피드 퀴즈 문제를 골라 보드·폰에 띄우고 바로 버저를 연다.
import { useState } from 'react';
import { socket, useStore } from '../../lib/socket.js';
import QuestionBank from './QuestionBank.jsx';

const STATUS = {
  locked: ['🔒 잠금 상태', 'text-slate-400'],
  ready: ['🟢 버저 활성화됨 — 입력 대기 중', 'text-emerald-400'],
  closed: ['⏹ 라운드 종료', 'text-amber-300'],
};

export default function BuzzerAdmin() {
  const buzzer = useStore('buzzer');
  const [error, setError] = useState('');
  if (!buzzer) return null;
  const { status, presses, round, question, revealed } = buzzer;
  const [label, color] = STATUS[status];
  const ask = (input) => socket.emit('buzzer:ask', input, (res) => setError(res?.ok ? '' : (res?.error ?? '')));

  return (
    <>
      <section className="grid grid-cols-2 gap-3">
        <button className="btn bg-emerald-600 py-6 text-lg" onClick={() => socket.emit('buzzer:open')}>
          ▶ 버저 활성화 {question ? '(다시 열기)' : '(라운드 시작)'}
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
      {error && <p className="rounded-xl bg-rose-900/60 p-3 text-sm text-rose-100">{error}</p>}

      {question && (
        <section className="card flex flex-col gap-2 ring-1 ring-indigo-400/50">
          <p className="text-xs text-slate-400">{question.corner}</p>
          <p className="text-xl font-black">{question.text}</p>
          {question.answer && (
            <p className="rounded-lg bg-slate-900 p-2 text-amber-200">
              정답: <b>{question.answer}</b>
            </p>
          )}
          <div className="flex gap-2">
            {question.answer && (
              <button className={`btn flex-1 ${revealed ? 'bg-slate-700' : 'bg-amber-400 text-slate-900'}`} onClick={() => socket.emit('buzzer:reveal', !revealed)}>
                {revealed ? '정답 가리기' : '💡 정답 공개'}
              </button>
            )}
          </div>
          <p className="text-xs text-slate-400">1등이 틀리면 위 [버저 활성화 (다시 열기)]로 같은 문제에 버저를 다시 엽니다. [잠금 / 리셋]을 누르면 문제가 내려갑니다.</p>
        </section>
      )}

      <section className="card flex flex-col gap-2">
        <h2 className="font-bold">선착순 기록 (최초 입력 후 2초간)</h2>
        {presses.length === 0 && <p className="text-sm text-slate-400">아직 입력이 없습니다.</p>}
        <ol className="flex flex-col gap-1">
          {presses.map((p) => (
            <li key={p.rank} className={`flex items-center gap-3 rounded-lg p-3 ${p.rank === 1 ? 'bg-emerald-700 text-xl' : 'bg-slate-900'}`}>
              <span className="w-10 font-black">{p.rank}등</span>
              <span className="flex-1 truncate font-bold">{p.name}</span>
              <span className="font-mono text-sm">{p.rank === 1 ? '기준' : `+${p.diffMs}ms`}</span>
            </li>
          ))}
        </ol>
        <p className="text-xs text-slate-400">맞히면 위 ⚡ 빠른 점수에서 그 사람(또는 팀)에게 점수를 주세요.</p>
      </section>

      <QuestionBank
        questions={buzzer.questions}
        currentId={question?.id}
        busy={!!question && status !== 'locked'}
        onAsk={ask}
        onClearPlayed={() => socket.emit('buzzer:clearPlayed')}
        file="content/speed-quiz.txt"
        hint="스피드 퀴즈: 문제를 누르면 보드와 폰에 문제가 나오고 버저가 바로 열립니다. 정답은 진행자에게만 보입니다."
      />
    </>
  );
}

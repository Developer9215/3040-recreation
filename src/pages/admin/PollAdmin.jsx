import { useState } from 'react';
import { socket, useStore } from '../../lib/socket.js';

const KINDS = [
  { id: 'choice', label: '객관식 (보기 고르기)' },
  { id: 'text', label: '주관식 (직접 적기)' },
  { id: 'pick', label: '지목하기 (참가자 중 한 명)' },
];
const KIND_NAME = { choice: '객관식', text: '주관식', pick: '지목하기' };
const PRESETS = ['O, X', '1번, 2번, 3번, 4번', '찬성, 반대'];
const STATUS = { idle: '대기 중', open: '🟢 진행 중', closed: '⏹ 마감 — 참가자에게 결과 공개됨' };

export default function PollAdmin() {
  const poll = useStore('poll');
  const [kind, setKind] = useState('choice');
  const [question, setQuestion] = useState('');
  const [optionsText, setOptionsText] = useState(PRESETS[0]);
  if (!poll) return null;

  const isText = kind === 'text';
  const isPick = kind === 'pick';
  const options = optionsText
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const valid = kind !== 'choice' || (options.length >= 2 && options.length <= 6);
  const open = poll.status === 'open';

  // 준비한 질문을 입력란으로 불러와 고쳐 쓸 수 있게 한다.
  const loadPreset = (p) => {
    setKind(p.kind);
    setQuestion(p.question);
    if (p.kind === 'choice') setOptionsText(p.options.join(', '));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <Presets presets={poll.presets ?? []} open={open} onLoad={loadPreset} />

      <section className="card flex flex-col gap-3">
        <h2 className="font-bold">형식</h2>
        <div className="grid grid-cols-3 gap-2">
          {KINDS.map((k) => (
            <button
              key={k.id}
              className={`btn ${kind === k.id ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`}
              onClick={() => setKind(k.id)}
            >
              {k.label}
            </button>
          ))}
        </div>
        <h2 className="font-bold">질문</h2>
        <input
          className="input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            isPick
              ? '예: 주일학교 때 헌금으로 오락실에 제일 많이 갔을 것 같은 사람은?'
              : isText
                ? '예: 수련회 하면 가장 먼저 떠오르는 것은?'
                : '예: 가짜는 몇 번일까요? (비워 두고 말로 질문해도 됩니다)'
          }
          maxLength={100}
        />
        {isPick ? (
          <p className="text-sm text-slate-400">
            지금 접속해 있는 참가자(이름 등록한 사람) 중 한 명을 고릅니다. 진행 중에 들어온 사람도 후보에 추가되고, 자기
            자신은 고를 수 없습니다. 누가 누구를 지목했는지는 진행자 화면에만 보입니다.
          </p>
        ) : isText ? (
          <p className="text-sm text-slate-400">
            참가자가 답을 직접 적습니다(30자 이내). 띄어쓰기·대소문자만 다른 답은 같은 답으로 묶여 집계됩니다.
          </p>
        ) : (
          <>
            <h2 className="font-bold">보기 (쉼표로 구분, 2~6개)</h2>
            <input className="input" value={optionsText} onChange={(e) => setOptionsText(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  className="rounded-lg bg-slate-700 px-3 py-2 text-sm font-bold"
                  onClick={() => setOptionsText(p)}
                >
                  {p}
                </button>
              ))}
            </div>
            {!valid && <p className="text-sm text-rose-300">보기를 2~6개 입력해 주세요.</p>}
          </>
        )}
        <button
          className="btn-ghost"
          disabled={!valid || !question.trim()}
          onClick={() => {
            socket.emit('poll:presetAdd', { kind, question, options });
            setQuestion('');
          }}
        >
          ＋ 준비한 질문 목록에 추가
        </button>
      </section>

      <section className="grid grid-cols-3 gap-3">
        <button
          className="btn bg-emerald-600 py-6"
          disabled={open || !valid}
          onClick={() => socket.emit('poll:open', { kind, question, options })}
        >
          ▶ 시작
        </button>
        <button className="btn bg-amber-500 py-6 text-slate-900" disabled={!open} onClick={() => socket.emit('poll:close')}>
          📣 마감 / 결과 공개
        </button>
        <button className="btn-danger py-6" onClick={() => socket.emit('poll:reset')}>
          ■ 초기화
        </button>
      </section>
      <p className="text-center font-bold text-slate-300">
        {STATUS[poll.status]}
        {poll.status !== 'idle' && ` · ${poll.total}명 참여`}
      </p>

      {poll.status !== 'idle' && (
        <section className="card flex flex-col gap-2">
          <h2 className="font-bold">{poll.question || '집계 현황'}</h2>
          {poll.kind === 'text' ? (
            <TextResults poll={poll} />
          ) : poll.kind === 'pick' ? (
            <PickResults poll={poll} />
          ) : (
            <ChoiceResults poll={poll} />
          )}
        </section>
      )}
    </>
  );
}

function ChoiceResults({ poll }) {
  return (
    <>
      {poll.options.map((option, i) => (
        <div key={i} className={`rounded-lg p-3 ${poll.answer === i ? 'bg-emerald-700' : 'bg-slate-700/60'}`}>
          <div className="flex items-center gap-3">
            <span className="flex-1 text-lg font-black">
              {option}
              {poll.answer === i && ' ✅'}
            </span>
            <span className="font-mono font-bold">{poll.counts?.[i] ?? 0}표</span>
            <button className="text-xs text-slate-300 underline" onClick={() => socket.emit('poll:answer', i)}>
              {poll.answer === i ? '정답 해제' : '정답으로 표시'}
            </button>
          </div>
          <p className="mt-1 text-sm text-slate-300">{poll.voters?.[i]?.join(', ') || '-'}</p>
        </div>
      ))}
      <p className="text-xs text-slate-400">
        퀴즈라면 정답을 표시해 두세요. 정답과 집계 결과는 마감 후에 참가자에게 공개됩니다.
      </p>
    </>
  );
}

function TextResults({ poll }) {
  const answers = poll.answers ?? [];
  return (
    <>
      {answers.length === 0 && <p className="text-sm text-slate-400">아직 제출된 답이 없습니다.</p>}
      {answers.map((a, i) => (
        <div key={i} className="rounded-lg bg-slate-700/60 p-3">
          <div className="flex items-center gap-3">
            <span className="flex-1 text-lg font-black break-all">{a.text}</span>
            <span className="font-mono font-bold">{a.count}표</span>
          </div>
          <p className="mt-1 text-sm text-slate-300">{a.voters?.join(', ') || '-'}</p>
        </div>
      ))}
      <p className="text-xs text-slate-400">
        마감하면 답과 표 수가 참가자에게 공개됩니다. 누가 적었는지는 진행자 화면에만 보입니다.
      </p>
    </>
  );
}

function PickResults({ poll }) {
  const picks = poll.picks ?? [];
  return (
    <>
      <p className="text-sm text-slate-400">후보 {poll.candidates?.length ?? 0}명</p>
      {picks.length === 0 && <p className="text-sm text-slate-400">아직 지목한 사람이 없습니다.</p>}
      {picks.map((p) => (
        <div key={p.index} className="rounded-lg bg-slate-700/60 p-3">
          <div className="flex items-center gap-3">
            <span className="flex-1 text-lg font-black break-all">{p.name}</span>
            <span className="font-mono font-bold">{p.count}표</span>
          </div>
          <p className="mt-1 text-sm text-slate-300">← {p.voters?.join(', ') || '-'}</p>
        </div>
      ))}
      <p className="text-xs text-slate-400">
        마감하면 지목된 사람과 표 수가 참가자에게 공개됩니다. 누가 지목했는지는 진행자 화면에만 보입니다.
      </p>
    </>
  );
}

/** 미리 준비한 질문 목록. 당일에는 [다음 질문 시작]만 누르면 된다. */
function Presets({ presets, open, onLoad }) {
  const next = presets.find((p) => !p.used);
  const start = (p) => socket.emit('poll:open', { presetId: p.id });

  return (
    <section className="card flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">
          준비한 질문{' '}
          <span className="text-sm font-normal text-slate-400">
            ({presets.filter((p) => p.used).length}/{presets.length} 진행)
          </span>
        </h2>
        {presets.some((p) => p.used) && (
          <button className="text-xs text-slate-400 underline" onClick={() => socket.emit('poll:presetResetUsed')}>
            진행 표시 지우기
          </button>
        )}
      </div>

      {presets.length === 0 ? (
        <p className="text-sm text-slate-400">
          아래에서 질문을 입력하고 [준비한 질문 목록에 추가]를 누르면 여기에 쌓입니다. 행사 전에 미리 넣어 두세요.
        </p>
      ) : (
        <>
          <button className="btn bg-emerald-600 py-4 text-lg" disabled={open || !next} onClick={() => start(next)}>
            {next ? `▶ 다음 질문 시작: ${next.question}` : '모든 질문을 진행했습니다'}
          </button>
          {open && <p className="text-center text-xs text-slate-400">진행 중인 질문을 마감하거나 초기화한 뒤 시작할 수 있습니다.</p>}
          <ol className="flex flex-col gap-2">
            {presets.map((p, i) => (
              <li key={p.id} className={`rounded-lg bg-slate-900 p-3 ${p.used ? 'opacity-50' : ''}`}>
                <div className="flex items-start gap-2">
                  <span className="w-6 shrink-0 font-black text-slate-400">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold break-all">
                      {p.used && '✓ '}
                      {p.question}
                    </p>
                    <p className="text-xs text-slate-400">
                      {p.kind === 'choice' ? `객관식 · ${p.options.join(' / ')}` : KIND_NAME[p.kind]}
                    </p>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-3 pl-8 text-xs text-slate-300">
                  <button className="font-bold text-emerald-300 underline disabled:opacity-40" disabled={open} onClick={() => start(p)}>
                    ▶ 시작
                  </button>
                  <button className="underline" onClick={() => onLoad(p)}>
                    입력란으로 불러오기
                  </button>
                  <button className="disabled:opacity-30" disabled={i === 0} onClick={() => socket.emit('poll:presetMove', p.id, -1)} aria-label="위로">
                    ▲
                  </button>
                  <button
                    className="disabled:opacity-30"
                    disabled={i === presets.length - 1}
                    onClick={() => socket.emit('poll:presetMove', p.id, 1)}
                    aria-label="아래로"
                  >
                    ▼
                  </button>
                  <button
                    className="ml-auto text-rose-300 underline"
                    onClick={() => window.confirm('이 질문을 목록에서 지울까요?') && socket.emit('poll:presetRemove', p.id)}
                  >
                    삭제
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

import { useState } from 'react';
import { socket, useStore } from '../lib/socket.js';
import { NameGate } from '../components/NameForm.jsx';
import { Center } from '../components/RankList.jsx';

export default function MiniPoll() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">🗳️ 투표 / OX 퀴즈</h1>
      <NameGate>
        <PollGame />
      </NameGate>
    </main>
  );
}

function PollGame() {
  const poll = useStore('poll');
  if (!poll) return <p className="text-slate-400">서버에 연결하는 중…</p>;

  if (poll.status === 'idle') {
    return (
      <Center>
        <p className="text-5xl">⏳</p>
        <p className="mt-4 text-xl font-bold">진행자의 질문을 기다려 주세요</p>
      </Center>
    );
  }

  return (
    <>
      {poll.question && <p className="card text-center text-xl font-bold">{poll.question}</p>}
      {poll.kind === 'text' ? (
        <TextPoll key={poll.round} poll={poll} />
      ) : poll.kind === 'pick' ? (
        <PickPoll key={poll.round} poll={poll} />
      ) : (
        <ChoicePoll poll={poll} />
      )}
    </>
  );
}

/** 객관식: 보기 중 하나를 고른다. */
function ChoicePoll({ poll }) {
  const { status, options, myChoice, counts, answer, total } = poll;
  const open = status === 'open';
  const hasAnswer = !open && answer !== null;

  return (
    <>
      <div className="flex flex-col gap-3">
        {options.map((option, i) => {
          const selected = myChoice === i;
          const correct = hasAnswer && answer === i;
          const percent = !open && total ? Math.round((counts[i] / total) * 100) : 0;
          return (
            <button
              key={i}
              disabled={!open}
              onClick={() => socket.emit('poll:vote', i)}
              className={`relative overflow-hidden rounded-2xl border-4 p-5 text-left text-2xl font-black transition select-none ${
                selected ? 'border-amber-400' : 'border-transparent'
              } ${correct ? 'bg-emerald-700' : 'bg-slate-700'} ${open ? 'active:scale-95' : ''}`}
            >
              {/* 마감 후 득표율 막대 */}
              {!open && (
                <span className="absolute inset-y-0 left-0 bg-white/15" style={{ width: `${percent}%` }} aria-hidden />
              )}
              <span className="relative flex items-center justify-between gap-3">
                <span>
                  {option}
                  {correct && ' ✅'}
                </span>
                {!open && (
                  <span className="font-mono text-lg font-bold">
                    {counts[i]}표 · {percent}%
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      <p className="text-center text-slate-300">
        {open
          ? myChoice === null
            ? '하나를 골라 주세요.'
            : '선택 완료! 마감 전까지 바꿀 수 있습니다.'
          : hasAnswer && myChoice !== null
            ? myChoice === answer
              ? '🎉 정답입니다!'
              : '아쉽지만 오답입니다.'
            : `투표가 마감되었습니다. (총 ${total}명)`}
      </p>
    </>
  );
}

/** 지목하기: 참가자 중 한 명을 고른다(나는 빼고). 마감 후에는 많이 지목된 순서를 본다. */
function PickPoll({ poll }) {
  const { status, candidates = [], myIndex, myChoice, picks, total } = poll;
  const [search, setSearch] = useState('');

  if (status === 'open') {
    const query = search.replace(/\s/g, '').toLowerCase();
    const list = candidates
      .map((name, index) => ({ name, index }))
      .filter((c) => c.index !== myIndex && (!query || c.name.replace(/\s/g, '').toLowerCase().includes(query)))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    return (
      <>
        <p className="text-center text-slate-300">
          {myChoice === null ? (
            '한 명을 지목해 주세요.'
          ) : (
            <>
              지목 완료: <b className="text-amber-300">{candidates[myChoice]}</b>
              <br />
              마감 전까지 바꿀 수 있습니다.
            </>
          )}
        </p>
        {candidates.length > 8 && (
          <input
            className="input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 이름으로 찾기"
            autoComplete="off"
          />
        )}
        <div className="grid grid-cols-2 gap-2">
          {list.map((c) => (
            <button
              key={c.index}
              onClick={() => socket.emit('poll:vote', c.index)}
              className={`rounded-2xl border-4 p-4 text-lg font-black break-all transition select-none active:scale-95 ${
                myChoice === c.index ? 'border-amber-400 bg-amber-500/30' : 'border-transparent bg-slate-700'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
        {list.length === 0 && (
          <p className="text-center text-slate-400">{query ? '찾는 이름이 없습니다.' : '지목할 수 있는 참가자가 없습니다.'}</p>
        )}
      </>
    );
  }

  const top = picks?.[0]?.count ?? 0;
  const me = picks?.find((p) => p.me);
  return (
    <>
      <ol className="flex flex-col gap-2">
        {picks?.map((p) => (
          <li
            key={p.index}
            className={`relative overflow-hidden rounded-2xl border-4 p-4 text-xl font-black ${
              p.mine ? 'border-amber-400' : 'border-transparent'
            } ${p.count === top ? 'bg-emerald-700' : 'bg-slate-700'}`}
          >
            <span
              className="absolute inset-y-0 left-0 bg-white/15"
              style={{ width: `${Math.round((p.count / total) * 100)}%` }}
              aria-hidden
            />
            <span className="relative flex items-center justify-between gap-3">
              <span className="break-all">
                {p.count === top && '👉 '}
                {p.name}
                {p.me && ' (나)'}
              </span>
              <span className="shrink-0 font-mono text-lg font-bold">{p.count}표</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="text-center text-slate-300">
        {total ? `마감되었습니다. (총 ${total}명)` : '지목한 사람이 없습니다.'}
        {me && (
          <>
            <br />
            <b className="text-amber-300">내가 {me.count}표를 받았어요!</b>
          </>
        )}
        {myChoice !== null && (
          <>
            <br />
            노란 테두리가 내가 지목한 사람입니다.
          </>
        )}
      </p>
    </>
  );
}

/** 주관식: 답을 직접 적어 낸다. 마감 후에는 같은 답끼리 묶인 집계를 본다. */
function TextPoll({ poll }) {
  const { status, myChoice, answers, total } = poll;
  const [draft, setDraft] = useState(myChoice ?? '');
  const value = draft.trim();

  if (status === 'open') {
    const submit = (e) => {
      e.preventDefault();
      if (value) socket.emit('poll:vote', value);
    };
    return (
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <input
          className="input text-center text-2xl font-bold"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="답을 적어 주세요"
          maxLength={30}
          autoComplete="off"
          enterKeyHint="send"
        />
        <button className="btn-primary py-4 text-lg" disabled={!value || value === myChoice}>
          {myChoice === null ? '제출하기' : '답 바꾸기'}
        </button>
        <p className="text-center text-slate-300">
          {myChoice === null ? (
            '답을 적고 제출해 주세요.'
          ) : (
            <>
              제출 완료: <b className="text-amber-300">{myChoice}</b>
              <br />
              마감 전까지 바꿀 수 있습니다.
            </>
          )}
        </p>
      </form>
    );
  }

  const top = answers?.[0]?.count ?? 0;
  return (
    <>
      <ol className="flex flex-col gap-2">
        {answers?.map((a, i) => (
          <li
            key={i}
            className={`relative overflow-hidden rounded-2xl border-4 p-4 text-xl font-black ${
              a.mine ? 'border-amber-400' : 'border-transparent'
            } ${a.count === top ? 'bg-emerald-700' : 'bg-slate-700'}`}
          >
            <span
              className="absolute inset-y-0 left-0 bg-white/15"
              style={{ width: `${Math.round((a.count / total) * 100)}%` }}
              aria-hidden
            />
            <span className="relative flex items-center justify-between gap-3">
              <span className="break-all">{a.text}</span>
              <span className="shrink-0 font-mono text-lg font-bold">{a.count}표</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="text-center text-slate-300">
        {total ? `마감되었습니다. (총 ${total}명)` : '제출된 답이 없습니다.'}
        {myChoice !== null && ' 노란 테두리가 내가 낸 답입니다.'}
      </p>
    </>
  );
}

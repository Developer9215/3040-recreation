// 문제 목록 (줄줄이 말해요·스피드 퀴즈 공통). 코너별로 접고 펼 수 있고, 진행한 문제는 표시한다.
// 문제를 누르면 바로 출제된다. 진행 중인 문제가 있으면 확인 팝업을 띄운다.
import { useState } from 'react';
import { confirmDialog } from '../../components/Dialog.jsx';

export default function QuestionBank({ questions = [], currentId, busy, onAsk, onClearPlayed, file, hint }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(() => new Set());
  const corners = [];
  for (const q of questions) {
    let group = corners.find((c) => c.name === q.corner);
    if (!group) corners.push((group = { name: q.corner, items: [] }));
    group.items.push(q);
  }
  const ask = async (input) => {
    if (busy && !(await confirmDialog('진행 중인 문제를 끝내고 새 문제를 낼까요?', { ok: '새 문제 내기' }))) return;
    onAsk(input);
  };
  const toggle = (name) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    return next;
  });
  // 코너에서 아직 안 한 문제 중 하나를 무작위로
  const randomFrom = (items) => {
    const left = items.filter((q) => !q.played);
    if (left.length) ask({ id: left[Math.floor(Math.random() * left.length)].id });
  };

  return (
    <section className="card flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">문제 내기</h2>
        <button className="text-xs text-slate-400 underline" onClick={onClearPlayed}>
          진행 표시 지우기
        </button>
      </div>
      {corners.length === 0 && <p className="text-sm text-slate-400">{file}에 문제가 없습니다.</p>}
      {corners.map((c) => {
        const left = c.items.filter((q) => !q.played).length;
        const isOpen = open.has(c.name);
        return (
          <div key={c.name} className="flex flex-col gap-1 rounded-xl bg-slate-900/60 p-2">
            <div className="flex items-center gap-2">
              <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => toggle(c.name)}>
                <span className="text-slate-400">{isOpen ? '▾' : '▸'}</span>
                <span className="truncate font-bold">{c.name}</span>
                <span className="shrink-0 text-xs text-slate-400">
                  남은 {left}/{c.items.length}
                </span>
              </button>
              <button className="shrink-0 rounded-lg bg-indigo-600 px-2 py-1 text-xs font-bold disabled:opacity-40" disabled={!left} onClick={() => randomFrom(c.items)}>
                🎲 랜덤 출제
              </button>
            </div>
            {isOpen &&
              c.items.map((q) => (
                <button
                  key={q.id}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2 text-left ${currentId === q.id ? 'bg-indigo-700' : q.played ? 'bg-slate-900 text-slate-500' : 'bg-slate-700'}`}
                  onClick={() => ask({ id: q.id })}
                >
                  <span className="min-w-0 flex-1">
                    {q.text}
                    {q.answer && <span className="block truncate text-xs text-slate-400">답: {q.answer}</span>}
                  </span>
                  {q.played && <span className="shrink-0 text-xs">✓ 진행함</span>}
                </button>
              ))}
          </div>
        );
      })}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) {
            ask({ text });
            setText('');
          }
        }}
      >
        <input className="input min-w-0 flex-1 py-2" value={text} onChange={(e) => setText(e.target.value)} placeholder="즉석 문제 직접 입력" maxLength={120} />
        <button className="btn-primary shrink-0" disabled={!text.trim()}>
          내기
        </button>
      </form>
      <p className="text-xs text-slate-400">
        {hint} 문제 파일: {file}
      </p>
    </section>
  );
}

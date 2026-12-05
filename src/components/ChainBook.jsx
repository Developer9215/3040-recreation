// 그림 릴레이 공개용 스케치북: 제시어 → 그림 → 글 → … 을 펼친 장까지 보여 준다 (공용 보드·참가자 폰 공통).
// 그림은 상태에 없어서 chain:page로 받아 오고, 한 번 받은 장은 기억해 둔다.
import { useEffect, useRef, useState } from 'react';
import { socket } from '../lib/socket.js';
import { StrokeView } from './DrawPad.jsx';

const cache = new Map(); // `${round}:${book}:${page}` -> strokes

function usePageStrokes(round, book, page) {
  const key = `${round}:${book}:${page}`;
  const [strokes, setStrokes] = useState(() => cache.get(key) ?? null);
  useEffect(() => {
    if (cache.has(key)) return setStrokes(cache.get(key));
    setStrokes(null);
    let alive = true;
    socket.emit('chain:page', { book, page }, (res) => {
      if (!res?.ok) return;
      cache.set(key, res.page.strokes ?? []);
      if (alive) setStrokes(res.page.strokes ?? []);
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return strokes;
}

function DrawingPage({ round, book, index, p, board }) {
  const strokes = usePageStrokes(round, book, index);
  return (
    <>
      <p className={`truncate font-bold text-slate-700 ${board ? 'text-xl' : 'text-sm'}`}>✏️ {p.by}의 그림</p>
      <div className={board ? 'flex min-h-0 flex-1 items-center justify-center' : ''} style={board ? { containerType: 'size' } : undefined}>
        {p.empty ? (
          <p className="py-6 text-center text-slate-400">(그리지 못했어요)</p>
        ) : strokes ? (
          <StrokeView strokes={strokes} fill={board} className="ring-1 ring-slate-300" />
        ) : (
          <p className="py-6 text-center text-slate-400">불러오는 중…</p>
        )}
      </div>
    </>
  );
}

function Page({ round, book, index, p, board, latest }) {
  const base = `sketch-page flex min-h-0 flex-col gap-1 overflow-hidden p-3 text-slate-900 ${latest ? 'outline-4 outline-amber-400' : ''} ${latest && board ? 'animate-[pop-in_0.5s_ease-out]' : ''}`;
  if (p.kind === 'draw') {
    return (
      <div className={base}>
        <DrawingPage round={round} book={book} index={index} p={p} board={board} />
      </div>
    );
  }
  const word = p.kind === 'word';
  return (
    <div className={`${base} justify-center text-center`}>
      <p className={`font-bold text-slate-500 ${board ? 'text-xl' : 'text-sm'}`}>{word ? `📕 ${p.by}의 제시어` : `📝 ${p.by}의 답`}</p>
      {p.empty ? (
        <p className={`text-slate-400 ${board ? 'text-2xl' : 'text-base'}`}>(적지 못했어요)</p>
      ) : (
        <p className={`font-black break-keep ${word ? 'text-rose-600' : 'text-indigo-700'} ${board ? 'text-5xl' : 'text-3xl'}`}>{p.text}</p>
      )}
    </div>
  );
}

/** reveal: 서버 view.reveal / round: 판 번호 / board: 공용 보드 크기 */
export default function ChainBook({ reveal, round, board = false }) {
  const endRef = useRef(null);
  const book = reveal?.book;
  const pages = reveal?.pages ?? [];
  useEffect(() => {
    if (!board) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [board, pages.length, book?.no]);
  if (!book) return null;
  const last = pages.length - 1 === book.pages - 1;
  const n = pages.length;
  const rows = n <= 4 ? 1 : n <= 8 ? 2 : 3;
  const cols = Math.ceil(n / rows);

  const verdict = last && (
    <p className={`rounded-2xl px-6 py-2 text-center font-black ${book.success ? 'bg-emerald-500 text-slate-900' : 'bg-slate-700 text-slate-100'} ${board ? 'text-4xl' : 'text-xl'} animate-[pop-in_0.5s_ease-out]`}>
      {book.success ? '🎉 전달 성공!' : '😂 이렇게 바뀌었어요!'}
    </p>
  );

  const head = (
    <div className="flex items-center justify-between gap-2">
      <p className={`font-black ${board ? 'text-3xl' : 'text-lg'}`}>
        📒 {book.owner}의 스케치북 <span className="font-normal text-slate-400">· {book.team}</span>
      </p>
      <p className={`shrink-0 text-slate-400 ${board ? 'text-2xl' : 'text-sm'}`}>
        {n}/{book.pages}장 · 스케치북 {reveal.current + 1}/{reveal.total}
      </p>
    </div>
  );

  if (board) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        {head}
        <div className="grid min-h-0 flex-1 gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>
          {pages.map((p, i) => (
            <Page key={i} round={round} book={book.no} index={i} p={p} board latest={i === n - 1} />
          ))}
        </div>
        {verdict}
      </div>
    );
  }
  return (
    <section className="flex flex-col gap-2">
      {head}
      {pages.map((p, i) => (
        <Page key={i} round={round} book={book.no} index={i} p={p} latest={i === n - 1} />
      ))}
      {verdict}
      <div ref={endRef} />
    </section>
  );
}

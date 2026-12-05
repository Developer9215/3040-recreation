// 그림 릴레이 진행: 시간·차례 설정 → 팀 미리보기·시작 → 진행 상황(차례 넘기기·시간 추가) → 스케치북 공개(장 넘기기·성공 판정) → 점수판 반영
import { useState } from 'react';
import { socket, useStore } from '../../lib/socket.js';
import { alertDialog, confirmDialog } from '../../components/Dialog.jsx';
import ResultApply from './ResultApply.jsx';
import { useNow } from '../Sketch.jsx';

export default function ChainAdmin() {
  const game = useStore('chain');
  if (!game) return <p className="text-slate-400">불러오는 중…</p>;
  const { status } = game;
  return (
    <>
      {status === 'idle' && <Setup game={game} />}
      {status === 'play' && <Playing game={game} />}
      {status === 'reveal' && <Reveal game={game} />}
      <ResultApply game="chain" compact={status !== 'reveal'} />
    </>
  );
}

function Choice({ label, values, value, unit, onPick }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-bold">{label}</p>
      <div className="flex flex-wrap gap-1">
        {values.map((v) => (
          <button key={v} className={`btn min-w-12 flex-1 px-2 py-2 ${v === value ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`} onClick={() => onPick(v)}>
            {v}
            {unit}
          </button>
        ))}
      </div>
    </div>
  );
}

function Setup({ game }) {
  const { settings, options, preview = [], words } = game;
  const set = (patch) =>
    socket.emit('chain:settings', { ...settings, ...patch }, (res) => {
      if (!res?.ok) alertDialog(res?.error ?? '바꾸지 못했습니다.');
    });
  const steps = Array.from({ length: options.maxSteps - options.minSteps + 1 }, (_, i) => options.minSteps + i);
  const playing = preview.filter((t) => t.size >= 2);
  const start = () =>
    socket.emit('chain:start', (res) => {
      if (!res?.ok) alertDialog(res?.error ?? '시작하지 못했습니다.');
    });

  return (
    <>
      <section className="card flex flex-col gap-3">
        <h2 className="font-bold">⚙️ 설정</h2>
        <Choice label="✏️ 그리기 시간" values={options.draw} value={settings.drawSec} unit="초" onPick={(v) => set({ drawSec: v })} />
        <Choice label="📝 적기 시간" values={options.write} value={settings.writeSec} unit="초" onPick={(v) => set({ writeSec: v })} />
        <Choice label="🔁 최대 차례 (팀원 수보다 많으면 팀원 수만큼)" values={steps} value={settings.maxSteps} unit="" onPick={(v) => set({ maxSteps: v })} />
        <p className="text-xs text-slate-400">
          제시어는 그림 맞히기와 같은 content/sketch-words.txt에서 무작위로 나눠 줍니다(지금 {words}개). 차례가 짝수면 마지막이 글, 홀수면 마지막이 그림이에요. 마지막 글이 제시어와 같으면 전달 성공.
        </p>
      </section>

      <section className="card flex flex-col gap-2">
        <h2 className="font-bold">👥 지금 접속한 팀 (시작하면 이대로 묶여요)</h2>
        {preview.length === 0 && <p className="text-sm text-slate-400">접속한 참가자가 없습니다.</p>}
        {preview.map((t) => (
          <div key={t.name} className={`rounded-xl p-3 ${t.size >= 2 ? 'bg-slate-900' : 'bg-rose-950/60'}`}>
            <p className="font-bold">
              {t.name} · {t.size}명 {t.size >= 2 ? <span className="text-sm font-normal text-amber-200">→ {Math.min(t.size, settings.maxSteps)}번 넘김</span> : <span className="text-sm font-normal text-rose-300">→ 1명이라 빠져요</span>}
            </p>
            <p className="text-sm text-slate-400">{t.names.join(', ')}</p>
          </div>
        ))}
        <p className="text-xs text-slate-400">팀원 수가 다르면 적은 팀이 먼저 끝나고 기다려요. 비슷하게 맞추려면 최대 차례를 줄이세요.</p>
        <button className="btn-primary py-5 text-xl" disabled={!playing.length} onClick={start}>
          ▶ 시작 ({playing.reduce((n, t) => n + t.size, 0)}명 · {playing.length}팀)
        </button>
      </section>
    </>
  );
}

function Playing({ game }) {
  const now = useNow(true, 500);
  const left = Math.max(0, Math.ceil((game.deadline - now) / 1000));
  const skip = async () => {
    if (await confirmDialog('아직 안 끝낸 사람은 지금까지 그린·적은 것으로 넘어갑니다.', { title: '다음 차례로 넘길까요?', ok: '넘기기' })) socket.emit('chain:skip');
  };
  const finish = async () => {
    if (await confirmDialog('남은 차례를 건너뛰고 지금까지의 스케치북을 공개합니다.', { title: '여기서 끝내고 공개할까요?', ok: '공개로', danger: true })) socket.emit('chain:finish');
  };
  const reset = async () => {
    if (await confirmDialog('이번 판 그림이 모두 사라집니다.', { title: '이번 판을 취소할까요?', ok: '판 취소', danger: true })) socket.emit('chain:reset');
  };
  return (
    <>
      <section className="card flex flex-col gap-3 text-center">
        <p className="text-lg font-bold">
          {game.step + 1}/{game.steps}번째 차례 · {game.kind === 'draw' ? '✏️ 그리기' : '📝 적기'}
        </p>
        <p className={`font-mono text-5xl font-black ${left <= 10 ? 'text-rose-400' : 'text-amber-300'}`}>{left}초</p>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn bg-slate-700" onClick={() => socket.emit('chain:addTime')}>
            ⏱ +15초
          </button>
          <button className="btn bg-indigo-600" onClick={skip}>
            ⏭ 지금 넘기기
          </button>
        </div>
        <p className="text-xs text-slate-400">모두 [다 했어요]를 누르거나 시간이 끝나면 자동으로 다음 차례로 넘어갑니다.</p>
      </section>
      <section className="card flex flex-col gap-2">
        <h2 className="font-bold">팀별 진행</h2>
        {game.teams.map((t) => (
          <div key={t.name} className="flex flex-col gap-1 rounded-xl bg-slate-900 p-3">
            <p className="font-bold">
              {t.name} <span className="text-sm font-normal text-slate-400">· {t.active ? `${t.done}/${t.size}명 완료` : '이 팀은 다 돌았어요'}</span>
            </p>
            {t.active && (
              <div className="flex flex-wrap gap-1 text-sm">
                {game.books
                  .filter((b) => b.team === t.name && b.holder)
                  .map((b) => (
                    <span key={b.no} className={`rounded-lg px-2 py-0.5 ${b.holder.done ? 'bg-emerald-700' : 'bg-slate-700'} ${b.holder.connected ? '' : 'opacity-50'}`}>
                      {b.holder.done ? '✅' : '✏️'} {b.holder.name}
                      {!b.holder.connected && ' (끊김)'}
                    </span>
                  ))}
              </div>
            )}
          </div>
        ))}
      </section>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn bg-amber-700" onClick={finish}>
          📖 여기서 끝내고 공개
        </button>
        <button className="btn bg-rose-900 text-rose-100" onClick={reset}>
          판 취소
        </button>
      </div>
    </>
  );
}

function Reveal({ game }) {
  const { reveal, books } = game;
  const [open, setOpen] = useState(false);
  const cur = reveal.book;
  const atEnd = reveal.current === reveal.total - 1 && reveal.page === cur.pages - 1;
  const reset = async () => {
    if (await confirmDialog('스케치북을 모두 지우고 대기 화면으로 돌아갑니다. 점수판에 반영할 거라면 먼저 반영하세요.', { title: '이번 판을 끝낼까요?', ok: '끝내기' })) socket.emit('chain:reset');
  };
  return (
    <>
      <section className="card flex flex-col gap-3">
        <p className="text-center font-bold">
          📒 {cur.owner}의 스케치북 ({cur.team}) · {reveal.page + 1}/{cur.pages}장
        </p>
        <p className="text-center text-sm text-slate-400">
          스케치북 {reveal.current + 1}/{reveal.total} · 제시어 <b className="text-amber-200">{books[reveal.current]?.word}</b> → 마지막 글 <b className="text-amber-200">{books[reveal.current]?.lastText || '-'}</b>
        </p>
        <div className="grid grid-cols-3 gap-2">
          <button className="btn bg-slate-700 py-5" onClick={() => socket.emit('chain:reveal', -1)}>
            ◀ 이전
          </button>
          <button className="btn-primary col-span-2 py-5 text-xl" disabled={atEnd} onClick={() => socket.emit('chain:reveal', 1)}>
            {reveal.page < cur.pages - 1 ? '다음 장 넘기기 ▶' : '다음 스케치북 ▶'}
          </button>
        </div>
        <button className="btn bg-slate-800 text-sm" onClick={() => socket.emit('chain:reveal', { book: reveal.current, all: true })}>
          이 스케치북 끝까지 펼치기
        </button>
      </section>

      <section className="card flex flex-col gap-2">
        <button className="flex items-center justify-between font-bold" onClick={() => setOpen(!open)}>
          <span>
            스케치북 {books.length}권 · 전달 성공 {books.filter((b) => b.success).length}권
          </span>
          <span className="text-sm text-slate-400">{open ? '접기 ▲' : '펼치기 ▼'}</span>
        </button>
        {open &&
          books.map((b, i) => (
            <div key={b.no} className={`flex items-center gap-2 rounded-xl p-2 ${i === reveal.current ? 'bg-indigo-900 ring-1 ring-indigo-400' : 'bg-slate-900'}`}>
              <button className="min-w-0 flex-1 text-left" onClick={() => socket.emit('chain:reveal', { book: i })}>
                <span className="block truncate text-sm font-bold">
                  {b.team} · {b.owner}
                </span>
                <span className="block truncate text-xs text-slate-400">
                  {b.word} → {b.lastText || '-'}
                </span>
              </button>
              <button className={`shrink-0 rounded-lg px-2 py-1 text-sm font-bold ${b.success ? 'bg-emerald-600' : 'bg-slate-700 text-slate-300'}`} onClick={() => socket.emit('chain:judge', b.no, !b.success)}>
                {b.success ? '✅ 성공' : '❌ 실패'}
              </button>
            </div>
          ))}
        <p className="text-xs text-slate-400">마지막 글이 제시어와 같으면(띄어쓰기·대소문자 무시) 자동으로 성공. 비슷한 답은 눌러서 성공으로 바꿀 수 있어요.</p>
      </section>
      <button className="btn bg-slate-700" onClick={reset}>
        이번 판 끝내기 (대기 화면으로)
      </button>
    </>
  );
}

// 진행자 화면 상단에 항상 떠 있는 빠른 점수 주기: 점수를 고르고 팀 또는 개인을 누르면 바로 반영된다.
// 게임은 점수를 자동으로 주지 않으므로, 게임 결과를 보고 여기서 준다.
// 지금 보고 있는 탭 이름이 기록에 함께 남고, 방금 준 점수는 바로 되돌릴 수 있다.
import { useState } from 'react';
import { socket, useStore } from '../../lib/socket.js';

const AMOUNTS = [5, 10, 20, 50, -5, -10]; // 음수는 실수 바로잡기용
const time = (ms) => new Date(ms).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

/** 기록 한 줄: "14:32 1팀 +3 · 줄줄이" [되돌리기] */
export function LogRow({ entry, compact = false }) {
  return (
    <div className={`flex items-center gap-2 text-sm ${entry.undone ? 'text-slate-500' : ''}`}>
      {!compact && <span className="shrink-0 font-mono text-xs text-slate-400">{time(entry.at)}</span>}
      <span className={`min-w-0 flex-1 truncate ${entry.undone ? 'line-through opacity-60' : ''}`}>
        <b>{entry.name}</b>
        {entry.kind === 'player' && <span className="text-slate-400"> (개인)</span>}{' '}
        <span className={entry.delta > 0 ? 'text-emerald-300' : 'text-rose-300'}>{signed(entry.delta)}점</span>
        {entry.note && <span className="text-slate-400"> · {entry.note}</span>}
      </span>
      <button className="shrink-0 rounded-lg bg-slate-700 px-2 py-1 text-xs text-slate-100" onClick={() => socket.emit('score:undo', entry.id)}>
        {entry.undone ? '다시 적용' : '↶ 되돌리기'}
      </button>
    </div>
  );
}

export default function QuickScore({ note }) {
  const score = useStore('score');
  const [amount, setAmount] = useState(10);
  const [target, setTarget] = useState('team'); // team | player
  const [open, setOpen] = useState(true);
  if (!score) return null;

  const teams = score.teams.filter((t) => t.members > 0 || t.score !== 0);
  // 개인: 팀별로 묶어 보기 쉽게 (팀 이름 → 이름 순)
  const players = [...score.players].sort((a, b) => (a.team || '￿').localeCompare(b.team || '￿', 'ko') || a.name.localeCompare(b.name, 'ko'));
  const last = score.log?.[0];
  const give = (kind, key) => socket.emit('score:add', kind, key, amount, note);
  const tag = <span className={amount > 0 ? 'text-amber-300' : 'text-rose-300'}>{signed(amount)}</span>;

  return (
    <section className="card sticky top-0 z-20 flex flex-col gap-2 shadow-xl ring-1 ring-slate-700">
      <div className="flex items-center gap-2">
        <h2 className="shrink-0 font-bold">⚡ 빠른 점수</h2>
        {open && (
          <div className="flex flex-1 gap-1">
            {AMOUNTS.map((n) => (
              <button
                key={n}
                onClick={() => setAmount(n)}
                className={`flex-1 rounded-lg py-1.5 text-sm font-black ${
                  amount === n ? (n > 0 ? 'bg-amber-400 text-slate-900' : 'bg-rose-500 text-white') : 'bg-slate-700 text-slate-300'
                }`}
              >
                {signed(n)}
              </button>
            ))}
          </div>
        )}
        <button className="ml-auto shrink-0 text-xs text-slate-400 underline" onClick={() => setOpen(!open)}>
          {open ? '접기' : '펼치기'}
        </button>
      </div>

      {open && (
        <>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-900 p-1 text-sm font-bold">
            {[
              ['team', `팀 (${teams.length})`],
              ['player', `개인 (${players.length})`],
            ].map(([id, label]) => (
              <button key={id} onClick={() => setTarget(id)} className={`rounded-md py-1 ${target === id ? 'bg-slate-600 text-white' : 'text-slate-400'}`}>
                {label}
              </button>
            ))}
          </div>
          {target === 'team' ? (
            teams.length === 0 ? (
              <p className="text-sm text-slate-400">팀이 없습니다. 참가자가 팀을 입력하거나 점수판 탭에서 팀을 정해 주세요.</p>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {teams.map((t) => (
                  <button
                    key={t.name}
                    onClick={() => give('team', t.name)}
                    className="flex items-center justify-between gap-2 rounded-xl bg-indigo-600 px-3 py-2.5 font-bold active:scale-95"
                  >
                    <span className="truncate">{t.name}</span>
                    <span className="shrink-0 rounded-md bg-indigo-900/70 px-1.5 text-sm">
                      {t.score}점 {tag}
                    </span>
                  </button>
                ))}
              </div>
            )
          ) : players.length === 0 ? (
            <p className="text-sm text-slate-400">이름을 등록한 참가자가 없습니다.</p>
          ) : (
            <div className="grid max-h-60 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-4">
              {players.map((p) => (
                <button
                  key={p.id}
                  onClick={() => give('player', p.id)}
                  className={`flex flex-col rounded-xl px-3 py-2 text-left active:scale-95 ${p.connected ? 'bg-teal-700' : 'bg-slate-700 text-slate-300'}`}
                >
                  <span className="truncate font-bold">{p.name}</span>
                  <span className="flex justify-between gap-1 text-xs">
                    <span className="truncate opacity-75">{p.team || '팀 없음'}</span>
                    <span className="shrink-0">
                      {p.score}점 {tag}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
          {last && (
            <div className="rounded-lg bg-slate-900 px-3 py-1.5">
              <LogRow entry={last} compact />
            </div>
          )}
        </>
      )}
    </section>
  );
}

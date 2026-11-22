import { useState } from 'react';
import { socket, useStore } from '../../lib/socket.js';
import RankList from '../../components/RankList.jsx';
import SketchCanvas from '../../components/SketchCanvas.jsx';
import { useNow } from '../Sketch.jsx';

const MODES = [
  { id: 'solo', label: '개인전', desc: '그린 사람 말고 모두가 맞힙니다. 가장 먼저 맞힌 사람 +1점, 그린 사람도 +1점.' },
  { id: 'team', label: '팀전', desc: '팀이 번갈아 그리고, 그린 사람의 팀원만 맞힐 수 있습니다. 맞히면 그 팀 +1점.' },
];
const SECONDS = [60, 90, 120];
const STATUS = {
  idle: '참가 대기 중',
  choosing: '🤔 제시어 고르는 중',
  drawing: '✏️ 그리는 중',
  reveal: '✅ 정답 공개',
  ended: '🏁 종료 — 결과 공개됨',
};

export default function SketchAdmin() {
  const game = useStore('sketch');
  const [mode, setMode] = useState('solo');
  const [seconds, setSeconds] = useState(90);
  const [perPerson, setPerPerson] = useState(1);
  const [error, setError] = useState('');
  if (!game) return null;

  const ack = (res) => setError(res?.ok ? '' : (res?.error ?? ''));
  const { status } = game;

  return (
    <>
      <p className="rounded-xl bg-amber-900/50 p-3 text-sm text-amber-100">
        ⚠ 진행자 화면에는 제시어가 보입니다. 진행자도 함께 맞힌다면 게임 중에는 이 탭을 보지 마세요.
      </p>
      <p className="text-center font-bold text-slate-300">
        {STATUS[status]}
        {status !== 'idle' && ` · ${game.mode === 'team' ? '팀전' : '개인전'} · ${game.total}명`}
        {game.turn && status !== 'ended' && ` · ${game.turn.no}/${game.totalTurns}번째`}
      </p>
      {error && <p className="rounded-xl bg-rose-900/60 p-3 text-sm text-rose-100">{error}</p>}

      {status === 'idle' && (
        <>
          <section className="card flex flex-col gap-3">
            <h2 className="font-bold">방식</h2>
            <Pick options={MODES.map((m) => [m.id, m.label])} value={mode} onChange={setMode} />
            <p className="text-sm text-slate-400">{MODES.find((m) => m.id === mode).desc}</p>
            <h2 className="font-bold">한 차례 제한 시간</h2>
            <Pick options={SECONDS.map((s) => [s, `${s}초`])} value={seconds} onChange={setSeconds} />
            <p className="text-xs text-slate-400">시간의 절반이 지나면 글자 수, 3/4이 지나면 초성이 힌트로 나옵니다.</p>
            <h2 className="font-bold">한 사람이 그리는 횟수</h2>
            <Pick options={[[1, '1번씩'], [2, '2번씩']]} value={perPerson} onChange={setPerPerson} />
            <p className="text-xs text-slate-400">
              총 {game.joinedCount * perPerson}차례 · 제시어 파일에 {game.words}개 (content/sketch-words.txt). 그리는 사람이 직접 정할 수도 있습니다.
            </p>
          </section>
          <JoinedList list={game.joinedList ?? []} />
          <button
            className="btn bg-emerald-600 py-5 text-lg"
            disabled={game.joinedCount < 2}
            onClick={() => socket.emit('sketch:begin', { mode, seconds, perPerson }, ack)}
          >
            ▶ 그림 맞히기 시작 ({game.joinedCount}명)
          </button>
          <p className="text-center text-xs text-slate-400">
            참가자는 [그림 맞히기] 화면을 열면 자동으로 참가 신청됩니다. 먼저 위의 [참가자 화면 보내기]로 모두를 불러 주세요. (2명 이상)
          </p>
        </>
      )}

      {game.turn && ['choosing', 'drawing', 'reveal'].includes(status) && <TurnPanel game={game} />}

      {status === 'ended' && <EndedPanel game={game} />}

      {status !== 'idle' && status !== 'ended' && <Standings game={game} live />}

      {status !== 'idle' && (
        <section className="grid grid-cols-2 gap-3">
          {status !== 'ended' && (
            <button
              className="btn-ghost"
              onClick={() => window.confirm('남은 차례를 건너뛰고 결과를 공개할까요?') && socket.emit('sketch:end')}
            >
              ■ 끝내고 결과 공개
            </button>
          )}
          <button
            className={`btn-danger ${status === 'ended' ? 'col-span-2' : ''}`}
            onClick={() => (status === 'ended' || window.confirm('진행 중인 판을 취소하고 처음으로 돌아갈까요?')) && socket.emit('sketch:reset')}
          >
            ↺ 처음으로 (새 판 준비)
          </button>
        </section>
      )}
    </>
  );
}

function Pick({ options, value, onChange }) {
  return (
    <div className="flex gap-2">
      {options.map(([id, label]) => (
        <button key={id} className={`btn flex-1 px-2 ${value === id ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`} onClick={() => onChange(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function JoinedList({ list }) {
  return (
    <section className="card flex flex-col gap-2">
      <h2 className="font-bold">참가 신청 {list.length}명</h2>
      {list.length === 0 && <p className="text-sm text-slate-400">아직 없습니다.</p>}
      <div className="flex flex-wrap gap-2">
        {list.map((p) => (
          <span key={p.id} className="flex items-center gap-2 rounded-lg bg-slate-700 px-3 py-1 text-sm">
            <span className={p.connected ? 'text-emerald-400' : 'text-rose-400'}>●</span>
            {p.name}
            <button className="text-slate-400" aria-label="제외" onClick={() => socket.emit('sketch:remove', p.id)}>
              ✕
            </button>
          </span>
        ))}
      </div>
    </section>
  );
}

function TurnPanel({ game }) {
  const { turn, status } = game;
  const now = useNow(status === 'drawing');
  const left = turn.endAt ? Math.max(0, turn.endAt - now) : 0;

  return (
    <section className="card flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={turn.drawerConnected ? 'text-emerald-400' : 'text-rose-400'}>●</span>
        <span className="text-lg font-black">✏️ {turn.drawer}</span>
        {turn.drawerTeam && <span className="text-sm text-slate-400">{turn.drawerTeam}</span>}
        {status === 'drawing' && (
          <span className={`ml-auto font-mono text-2xl font-black ${left < 10000 ? 'text-rose-400' : ''}`}>{Math.ceil(left / 1000)}초</span>
        )}
      </div>

      {status === 'choosing' ? (
        <>
          <p className="text-sm text-slate-300">
            제시어 고르는 중 · 후보: <span className="font-bold">{turn.choices?.join(', ') || '없음 (직접 입력)'}</span>
          </p>
          {!turn.drawerConnected && <p className="text-sm text-rose-300">그리는 사람의 접속이 끊겼습니다. [다음 사람으로]를 눌러 넘겨 주세요.</p>}
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-ghost" onClick={() => socket.emit('sketch:reroll')}>
              🎲 후보 바꾸기
            </button>
            <button className="btn-ghost" onClick={() => socket.emit('sketch:skip')}>
              ⏭ 다음 사람으로
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-xl">
            제시어 <span className="font-black text-amber-300">{turn.word}</span>
            {status === 'reveal' && (
              <span className="ml-2 text-base text-slate-300">
                → {turn.solver ? `${turn.solver}${turn.solverTeam ? ` (${turn.solverTeam})` : ''} 정답${turn.solvedBy === 'admin' ? ' (인정)' : ''}` : turn.endedBy === 'timeout' ? '시간 종료' : '건너뜀'}
              </span>
            )}
          </p>
          <SketchCanvas turn={turn.no} />
          {status === 'drawing' && (
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-ghost" onClick={() => socket.emit('sketch:extend')}>
                +20초
              </button>
              <button className="btn-ghost" onClick={() => window.confirm('이번 차례를 끝내고 정답을 공개할까요?') && socket.emit('sketch:skip')}>
                ⏭ 정답 공개하고 끝내기
              </button>
            </div>
          )}
          {status === 'reveal' && (
            <button className="btn bg-emerald-600 py-4 text-lg" onClick={() => socket.emit('sketch:next')}>
              {turn.no < game.totalTurns ? '▶ 다음 차례' : '🏁 결과 보기'}
            </button>
          )}
        </>
      )}

      {game.feed.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-bold text-slate-400">나온 답 (최근 순)</h3>
          {[...game.feed].reverse().map((f, i) => (
            <div key={i} className={`flex items-center gap-2 rounded-lg px-3 py-1 text-sm ${f.correct ? 'bg-emerald-800' : 'bg-slate-900'}`}>
              <span className="min-w-0 flex-1 truncate">{f.correct ? `🎉 ${f.name} 정답` : `${f.name}: ${f.text}`}</span>
              {f.canAccept && (
                <button className="shrink-0 rounded-lg bg-emerald-600 px-2 py-1 text-xs font-bold" onClick={() => socket.emit('sketch:accept', f.id)}>
                  정답 인정
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Standings({ game, live }) {
  const team = game.mode === 'team';
  return (
    <section className="card flex flex-col gap-2">
      <h2 className="font-bold">{live ? '현재 점수' : '🏆 결과'}</h2>
      <RankList
        rows={game.standings.map((s) => ({
          rank: s.rank,
          label: team && s.isTeam ? `${s.name} (${s.members}명)` : s.name,
          value: `${s.points}점`,
          highlight: !live && s.rank === 1,
        }))}
      />
    </section>
  );
}

/** 결과 + 점수판 반영 */
function EndedPanel({ game }) {
  const rows = game.result ?? [];
  const apply = () => {
    if (!window.confirm('이번 판 점수를 점수판에 더할까요?')) return;
    for (const r of rows) socket.emit('score:add', r.kind, r.key, r.points, '그림 맞히기');
    socket.emit('sketch:applied');
  };
  return (
    <>
      <Standings game={game} />
      <button className="btn-primary py-4" disabled={game.applied || rows.length === 0} onClick={apply}>
        {game.applied
          ? '✓ 점수판에 반영함'
          : `🏅 점수판에 더하기 (${game.mode === 'team' ? '팀 점수' : '개인 점수'})`}
      </button>
      {game.mode === 'team' && <p className="text-center text-xs text-slate-400">팀을 입력하지 않아 1인 팀으로 참가한 사람의 점수는 더하지 않습니다.</p>}
    </>
  );
}

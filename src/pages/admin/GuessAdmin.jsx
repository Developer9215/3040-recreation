import { useEffect, useState } from 'react';
import { serverNow, socket, useStore } from '../../lib/socket.js';
import RankList from '../../components/RankList.jsx';

const MODES = [
  { id: 'solo', label: '개인전', desc: '점수 순으로 순위를 매기고, 같으면 먼저 맞힌 사람이 앞섭니다. 모두 맞히거나 [종료]를 누르면 끝납니다.' },
  { id: 'team', label: '팀전', desc: '제한 시간 안에 팀원들이 얻은 점수 합으로 승패를 정합니다. 같으면 그 점수에 먼저 도달한 팀이 이깁니다.' },
];
const SCORE_RULE = '맞힌 사람 +1점, 그 제시어를 정해 준 사람도 +1점. [인정 취소]하면 두 점수가 함께 빠집니다.';
const MINUTE_PRESETS = [3, 5, 7, 10];
const STATUS = { idle: '참가 대기 중', writing: '🖊 제시어 정하는 중', playing: '🟢 진행 중', ended: '⏹ 종료 — 결과 공개됨' };

export default function GuessAdmin() {
  const game = useStore('guess');
  const [mode, setMode] = useState('solo');
  const [minutes, setMinutes] = useState('5');
  const [error, setError] = useState('');
  if (!game) return null;

  const ack = (res) => setError(res?.ok ? '' : (res?.error ?? ''));
  const begin = () => socket.emit('guess:begin', { mode, minutes: Number(minutes) }, ack);

  return (
    <>
      <p className="rounded-xl bg-amber-900/50 p-3 text-sm text-amber-100">
        ⚠ 진행자 화면에는 모든 참가자의 제시어가 보입니다. 진행자도 함께 참가한다면 게임 중에는 이 탭을 보지 마세요.
      </p>
      <p className="text-center font-bold text-slate-300">
        {STATUS[game.status]}
        {game.status !== 'idle' && ` · ${game.mode === 'team' ? '팀전' : '개인전'} · ${game.total}명`}
      </p>
      {error && <p className="rounded-xl bg-rose-900/60 p-3 text-sm text-rose-100">{error}</p>}

      {game.status === 'idle' && (
        <>
          <section className="card flex flex-col gap-3">
            <h2 className="font-bold">방식</h2>
            <div className="grid grid-cols-2 gap-2">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  className={`btn ${mode === m.id ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`}
                  onClick={() => setMode(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <p className="text-sm text-slate-400">{MODES.find((m) => m.id === mode).desc}</p>
            <p className="text-sm text-amber-200">🏅 {SCORE_RULE}</p>
            {mode === 'team' && (
              <>
                <h2 className="font-bold">제한 시간(분)</h2>
                <div className="flex gap-2">
                  <input
                    className="input w-20 text-center"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={30}
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                  />
                  {MINUTE_PRESETS.map((n) => (
                    <button
                      key={n}
                      className={`btn flex-1 px-1 ${Number(minutes) === n ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`}
                      onClick={() => setMinutes(String(n))}
                    >
                      {n}분
                    </button>
                  ))}
                </div>
                <p className="text-xs text-slate-400">
                  출제자는 다른 팀 사람 중에서 랜덤으로 정해집니다. 팀을 입력하지 않은 참가자는 1인 팀으로 참가합니다.
                </p>
              </>
            )}
          </section>
          <JoinedList list={game.joinedList ?? []} />
          <button className="btn bg-emerald-600 py-5 text-lg" disabled={game.joinedCount < 2} onClick={begin}>
            🎲 출제자 배정하고 제시어 받기 ({game.joinedCount}명)
          </button>
          <p className="text-center text-xs text-slate-400">
            참가자는 [양세찬 게임] 화면을 열면 자동으로 참가 신청됩니다. 먼저 위의 [참가자 화면 보내기]로 모두를 불러 주세요. (2명 이상)
          </p>
        </>
      )}

      {game.status === 'writing' && (
        <>
          <p className="text-center text-lg font-black">
            제시어 {game.written}/{game.total}명 완료
          </p>
          <PlayerTable game={game} />
          <section className="grid grid-cols-2 gap-3">
            <button
              className="btn-ghost"
              onClick={() =>
                window.confirm('출제자를 다시 랜덤으로 배정할까요? 지금까지 입력된 제시어는 지워집니다.') &&
                socket.emit('guess:reassign')
              }
            >
              🎲 출제자 다시 배정
            </button>
            <button
              className="btn bg-emerald-600 py-4 text-lg"
              disabled={game.written < game.total}
              onClick={() => socket.emit('guess:start', ack)}
            >
              ▶ 게임 시작
            </button>
          </section>
        </>
      )}

      {game.status === 'playing' && <PlayingPanel game={game} />}

      {game.status === 'ended' && (
        <>
          <Results game={game} />
          <ApplyScores game={game} />
          <PlayerTable game={game} />
        </>
      )}

      {game.status !== 'idle' && (
        <button
          className="btn-danger"
          onClick={() => (game.status === 'ended' || window.confirm('진행 중인 판을 취소하고 처음으로 돌아갈까요?')) && socket.emit('guess:reset')}
        >
          ↺ 처음으로 (새 판 준비)
        </button>
      )}
    </>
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
            <button className="text-slate-400" aria-label="제외" onClick={() => socket.emit('guess:remove', p.id)}>
              ✕
            </button>
          </span>
        ))}
      </div>
    </section>
  );
}

function PlayingPanel({ game }) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const timer = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(timer);
  }, []);
  const left = game.endAt ? Math.max(0, game.endAt - now) : null;

  return (
    <>
      <section className="card flex items-center justify-between gap-3">
        <span className="text-lg font-black">
          맞힌 사람 {game.solvedCount}/{game.total}
        </span>
        {left !== null && (
          <span className="flex items-center gap-2">
            <button className="rounded-lg bg-slate-700 px-2 py-1 text-sm" onClick={() => socket.emit('guess:extend', -1)}>
              −1분
            </button>
            <span className={`font-mono text-2xl font-black ${left < 30000 ? 'text-rose-400' : ''}`}>
              {Math.floor(left / 60000)}:{String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}
            </span>
            <button className="rounded-lg bg-slate-700 px-2 py-1 text-sm" onClick={() => socket.emit('guess:extend', 1)}>
              +1분
            </button>
          </span>
        )}
      </section>
      <Results game={game} live />
      <PlayerTable game={game} />
      <button
        className="btn bg-amber-500 py-5 text-lg text-slate-900"
        onClick={() => window.confirm('게임을 끝내고 결과를 공개할까요?') && socket.emit('guess:end')}
      >
        ■ 종료하고 결과 공개
      </button>
    </>
  );
}

/** 참가자별 출제자·제시어·진행 상황 */
function PlayerTable({ game }) {
  const { status } = game;
  return (
    <section className="card flex flex-col gap-2">
      <h2 className="font-bold">참가자별 제시어</h2>
      {game.players.map((p) => (
        <div key={p.no} className={`rounded-lg p-3 ${p.solved ? 'bg-emerald-900/60' : 'bg-slate-900'}`}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className={p.connected ? 'text-emerald-400' : 'text-rose-400'}>●</span>
            <span className="font-bold">{p.name}</span>
            <span className="text-xs text-slate-400">출제: {p.writer ?? '없음 → 진행자가 입력'}</span>
            {status !== 'writing' && (
              <span className="ml-auto text-xs text-slate-300">
                {p.solved ? `✓ ${p.solvedBy === 'admin' ? '진행자 인정' : '맞힘'}` : `시도 ${p.attempts}회`} · {p.points}점
              </span>
            )}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <WordInput key={`${game.round}-${p.no}-${p.word}`} player={p} editable={!p.solved && status !== 'ended'} />
            {status === 'playing' && (
              <button
                className={`shrink-0 rounded-lg px-3 py-2 text-sm font-bold ${p.solved ? 'bg-slate-700' : 'bg-emerald-600'}`}
                onClick={() => socket.emit('guess:accept', p.no)}
              >
                {p.solved ? '인정 취소' : '정답 인정'}
              </button>
            )}
            {status !== 'ended' && (
              <button
                className="shrink-0 text-xs text-rose-300 underline"
                onClick={() =>
                  window.confirm(`${p.name}님을 이번 판에서 뺄까요?`) && socket.emit('guess:remove', p.id)
                }
              >
                제외
              </button>
            )}
          </div>
          {status === 'playing' && !p.solved && p.lastGuess && (
            <p className="mt-1 text-xs text-slate-400">마지막 답: "{p.lastGuess}"</p>
          )}
        </div>
      ))}
    </section>
  );
}

/** 진행자가 제시어를 직접 입력·수정 (입력란을 벗어나거나 Enter를 누르면 저장) */
function WordInput({ player, editable }) {
  const [value, setValue] = useState(player.word);
  const save = () => {
    if (value.trim() && value.trim() !== player.word) socket.emit('guess:setWord', player.no, value);
  };
  if (!editable) return <span className="flex-1 text-lg font-black break-all">{player.word}</span>;
  return (
    <input
      className="input min-w-0 flex-1 py-2"
      value={value}
      placeholder="아직 안 정함"
      maxLength={20}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}

function Results({ game, live }) {
  const title = live ? '현재 순위' : '🏆 결과';
  if (game.mode === 'team') {
    return (
      <section className="card flex flex-col gap-2">
        <h2 className="font-bold">{title} <span className="text-sm font-normal text-slate-400">(팀원 점수 합)</span></h2>
        <RankList
          rows={game.teams.map((t) => ({
            rank: t.rank,
            label: t.isTeam ? `${t.name} (${t.members}명)` : t.name,
            value: `${t.points}점 · 맞힘 ${t.solved}/${t.members}`,
            highlight: !live && t.rank === 1,
          }))}
        />
      </section>
    );
  }
  return (
    <section className="card flex flex-col gap-2">
      <h2 className="font-bold">{title}</h2>
      <RankList rows={soloRows(game.players, !live)} />
    </section>
  );
}

/** 개인전 순위 행: 점수 순, 0점은 뒤에 흐리게 */
const soloRows = (players, final) =>
  [...players]
    .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || b.points - a.points)
    .map((p) => ({
      rank: p.rank,
      label: p.name,
      value: `${p.points}점${p.solved ? ' · 맞힘' : ''}`,
      highlight: final && p.rank === 1,
      dim: !p.points,
    }));

/** 이번 판 점수를 점수판에 더하기 */
function ApplyScores({ game }) {
  const rows = game.result ?? [];
  const team = game.mode === 'team';
  const apply = () => {
    if (!window.confirm('이번 판 점수를 점수판에 더할까요?')) return;
    for (const r of rows) socket.emit('score:add', r.kind, r.key, r.points, '양세찬 게임');
    socket.emit('guess:applied');
  };
  return (
    <>
      <button className="btn-primary py-4" disabled={game.applied || rows.length === 0} onClick={apply}>
        {game.applied ? '✓ 점수판에 반영함' : `🏅 점수판에 더하기 (${team ? '팀 점수' : '개인 점수'})`}
      </button>
      <p className="text-center text-xs text-slate-400">
        {SCORE_RULE}
        {team && ' 팀을 입력하지 않아 1인 팀으로 참가한 사람의 점수는 더하지 않습니다.'}
      </p>
    </>
  );
}

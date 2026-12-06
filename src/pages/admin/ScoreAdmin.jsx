import { useState } from 'react';
import { socket, useStore } from '../../lib/socket.js';
import { LogRow } from './QuickScore.jsx';
import { alertDialog, confirmDialog } from '../../components/Dialog.jsx';
import AvatarAdmin from './AvatarAdmin.jsx';

const DELTAS = [-10, 10, 20, 50]; // 점수는 10점 단위

export default function ScoreAdmin() {
  const score = useStore('score');
  if (!score) return null;

  return (
    <>
      {score.final?.length > 0 && <FinalPanel score={score} />}

      <section className="card flex flex-col gap-2">
        <h2 className="font-bold">팀 점수 <span className="text-sm font-normal text-slate-400">(팀에 직접 주는 점수)</span></h2>
        {score.teams.length === 0 && (
          <p className="text-sm text-slate-400">참가자가 이름 입력 화면에서 팀을 입력하면 여기에 나타납니다.</p>
        )}
        {score.teams.map((t) => (
          <Row
            key={t.name}
            kind="team"
            id={t.name}
            rank={t.rank}
            score={t.score}
            label={t.name}
            sub={`${t.members}명`}
            // 팀원이 없는 팀(오타로 생겼다가 고친 팀 등)만 삭제 가능
            onRemove={t.members === 0 ? () => socket.emit('score:remove', 'team', t.name) : null}
          />
        ))}
      </section>

      <section className="card flex flex-col gap-2">
        <h2 className="font-bold">
          개인 점수 <span className="text-sm font-normal text-slate-400">(참가자 {score.players.length}명)</span>
        </h2>
        {score.players.length === 0 && <p className="text-sm text-slate-400">아직 참가자가 없습니다.</p>}
        {score.players.map((p) => (
          <Row
            key={p.id}
            kind="player"
            id={p.id}
            rank={p.rank}
            score={p.score}
            label={p.me ? `${p.name} (이 기기)` : p.name}
            sub={p.team || '팀 없음'}
            dim={!p.connected}
            onEditTeam={() => {
              const team = window.prompt(`${p.name} 님의 팀 (비우면 팀 없음)`, p.team);
              if (team !== null) socket.emit('score:setTeam', p.id, team);
            }}
            onRemove={() => removePlayer(p)}
          />
        ))}
        <OfflineRemove players={score.players} />
      </section>

      <AvatarAdmin />

      <ScoreLog log={score.log ?? []} />

      <button
        className="self-center text-sm text-slate-400 underline"
        onClick={() => window.confirm('모든 팀·개인 점수를 0점으로 초기화할까요?') && socket.emit('score:resetAll')}
      >
        전체 점수 초기화
      </button>
    </>
  );
}

/** 참가자 삭제 (진행자 본인, 중복 접속, 게임에 참가하지 않는 사람 등) */
async function removePlayer(p) {
  const lines = [
    p.connected ? '지금 접속 중이에요. 그 기기는 이름 입력 화면으로 돌아가고, 이름을 다시 적으면 새로 참가해요.' : '접속이 끊긴 참가자예요.',
    p.score ? `개인 점수 ${p.score}점도 함께 지워져 팀 합산에서 빠져요.` : '',
  ].filter(Boolean);
  const ok = await confirmDialog(lines.join('\n'), { title: `${p.name} 님을 목록에서 삭제할까요?`, ok: '삭제', danger: true });
  if (ok) socket.emit('score:remove', 'player', p.id);
}

/** 접속이 끊긴 참가자 한꺼번에 삭제 */
function OfflineRemove({ players }) {
  const offline = players.filter((p) => !p.connected);
  if (!offline.length) return null;
  const run = async () => {
    const scored = offline.filter((p) => p.score).length;
    const ok = await confirmDialog(
      `${offline.map((p) => p.name).join(', ')}${scored ? `\n\n이 중 ${scored}명은 개인 점수가 있어요. 삭제하면 팀 합산에서 빠져요.` : ''}`,
      { title: `접속이 끊긴 ${offline.length}명을 삭제할까요?`, ok: '모두 삭제', danger: true },
    );
    if (!ok) return;
    const res = await socket.timeout(5000).emitWithAck('score:removeOffline').catch(() => null);
    if (!res?.ok) alertDialog('삭제하지 못했어요. 다시 눌러 주세요.');
  };
  return (
    <button className="btn-ghost mt-1 text-sm text-rose-200" onClick={run}>
      🧹 접속이 끊긴 참가자 {offline.length}명 모두 삭제
    </button>
  );
}

function Row({ kind, id, rank, score, label, sub, dim, onEditTeam, onRemove }) {
  const edit = () => {
    const input = window.prompt(`${label}의 점수`, score);
    if (input === null || input.trim() === '') return;
    const value = Number(input);
    if (Number.isInteger(value)) socket.emit('score:set', kind, id, value);
    else window.alert('정수를 입력해 주세요.');
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-700/60 p-2">
      <span className="w-9 shrink-0 font-black">{rank}등</span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-bold ${dim ? 'text-slate-500 line-through' : ''}`}>{label}</span>
        <span className="flex gap-2 text-xs text-slate-400">
          {sub}
          {onEditTeam && (
            <button className="underline" onClick={onEditTeam}>
              팀 변경
            </button>
          )}
          {onRemove && (
            <button className="text-rose-300 underline" onClick={onRemove}>
              삭제
            </button>
          )}
        </span>
      </span>
      <button className="w-16 rounded-lg bg-slate-900 py-2 text-center font-mono text-lg font-bold" onClick={edit} title="점수 직접 수정">
        {score}
      </button>
      <span className="flex gap-1">
        {DELTAS.map((d) => (
          <button
            key={d}
            className={`w-10 rounded-lg py-2 text-sm font-bold active:scale-95 ${d < 0 ? 'bg-rose-700' : 'bg-emerald-700'}`}
            onClick={() => socket.emit('score:add', kind, id, d, '점수판')}
          >
            {d > 0 ? `+${d}` : d}
          </button>
        ))}
      </span>
    </div>
  );
}

/** 최종 팀 점수 미리보기와 공개 버튼 */
function FinalPanel({ score }) {
  const { includeMembers } = score;
  const reveal = () => {
    if (!window.confirm('최종 팀 점수를 공개할까요? 모든 참가자 화면이 점수판으로 이동합니다.')) return;
    socket.emit('score:reveal', true);
    socket.emit('nav:go', '/scores');
  };
  return (
    <section className={`card flex flex-col gap-2 ${score.revealed ? 'ring-2 ring-amber-400' : ''}`}>
      <h2 className="font-bold">
        🏆 최종 팀 점수{' '}
        <span className="text-sm font-normal text-slate-400">{score.revealed ? '(참가자에게 공개 중)' : '(미리보기 — 아직 비공개)'}</span>
      </h2>
      <label className="flex items-center gap-2 rounded-lg bg-slate-900 p-3 font-bold">
        <input
          type="checkbox"
          className="h-5 w-5 accent-amber-400"
          checked={includeMembers}
          onChange={(e) => socket.emit('score:includeMembers', e.target.checked)}
        />
        개인 점수를 팀 점수에 합산
      </label>
      <ol className="flex flex-col gap-1">
        {score.final.map((t) => (
          <li key={t.name} className="flex items-center gap-3 rounded-lg bg-slate-700/60 p-2">
            <span className="w-9 shrink-0 font-black">{t.rank}등</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold">{t.name}</span>
              <span className="text-xs text-slate-400">
                {includeMembers ? `팀 점수 ${t.teamScore} + 개인 합계 ${t.memberScore}` : '팀 점수만 반영'} ({t.members}명)
              </span>
            </span>
            <span className="font-mono text-lg font-black text-amber-300">{t.score}점</span>
          </li>
        ))}
      </ol>
      {score.revealed ? (
        <button className="btn-ghost" onClick={() => socket.emit('score:reveal', false)}>
          공개 취소 (참가자 화면에서 숨기기)
        </button>
      ) : (
        <button className="btn bg-amber-400 py-4 text-lg text-slate-900" onClick={reveal}>
          🏆 최종 팀 점수 공개
        </button>
      )}
      <p className="text-xs text-slate-400">
        {includeMembers
          ? '개인 점수는 그 참가자가 지금 속한 팀에 합산됩니다. 팀이 없는 참가자의 점수는 합산되지 않습니다. '
          : '팀에 직접 준 점수만으로 순위를 매깁니다. 개인 점수는 개인 순위에만 쓰입니다. '}
        공개 중에 점수나 합산 여부를 바꾸면 참가자 화면에 바로 반영됩니다.
      </p>
    </section>
  );
}

/** 점수 기록 (최근 순). 잘못 준 점수는 되돌리기, 되돌린 기록은 다시 적용 가능 */
function ScoreLog({ log }) {
  const [all, setAll] = useState(false);
  const shown = all ? log : log.slice(0, 10);
  return (
    <section className="card flex flex-col gap-2">
      <h2 className="font-bold">
        📜 점수 기록 <span className="text-sm font-normal text-slate-400">(최근 순)</span>
      </h2>
      {log.length === 0 && <p className="text-sm text-slate-400">아직 기록이 없습니다.</p>}
      {shown.map((e) => (
        <LogRow key={e.id} entry={e} />
      ))}
      {log.length > 10 && (
        <button className="self-center text-sm text-slate-400 underline" onClick={() => setAll(!all)}>
          {all ? '접기' : `전체 보기 (${log.length}개)`}
        </button>
      )}
    </section>
  );
}

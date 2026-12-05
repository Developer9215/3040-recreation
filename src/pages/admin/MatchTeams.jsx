// 참가 팀 정하기: 팀이 많을 때 일부 팀만 게임에 참가시킨다 (예: 4팀을 2팀씩 나눠 진행).
// 고른 팀의 사람만 참가 신청·버저·기록을 할 수 있고, 나머지 폰에는 응원 안내가 뜬다.
// 진행 중인 판(양세찬·그림 맞히기의 참가자)은 바꾸지 않으므로 판을 시작하기 전에 정한다.
import { socket, useStore } from '../../lib/socket.js';
import { matchLabel } from '../../lib/match.js';

export default function MatchTeams() {
  const nav = useStore('nav');
  const score = useStore('score');
  if (!nav || !score) return null;
  const selected = nav.teams ?? [];
  // 팀원이 있는 팀 + 이미 고른 팀
  const teams = [...new Set([...score.teams.filter((t) => t.members > 0).map((t) => t.name), ...selected])].sort((a, b) => a.localeCompare(b, 'ko'));
  const toggle = (name) => {
    const next = selected.includes(name) ? selected.filter((t) => t !== name) : [...selected, name];
    socket.emit('nav:teams', next.length ? next : null);
  };
  const membersOf = (name) => score.teams.find((t) => t.name === name)?.members ?? 0;

  return (
    <section className={`card flex flex-col gap-2 ${nav.teams ? 'ring-2 ring-indigo-400' : ''}`}>
      <div className="flex items-center justify-between">
        <h2 className="font-bold">
          🎯 참가 팀 <span className="text-sm font-normal text-slate-400">{nav.teams ? matchLabel(nav.teams) : '전체 참가'}</span>
        </h2>
        <button className="text-xs text-slate-400 underline disabled:no-underline disabled:opacity-50" disabled={!nav.teams} onClick={() => socket.emit('nav:teams', null)}>
          전체 참가로
        </button>
      </div>
      {teams.length === 0 ? (
        <p className="text-sm text-slate-400">아직 팀이 없습니다. 점수판 탭에서 참가자 팀을 정해 주세요.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {teams.map((t) => (
            <button
              key={t}
              onClick={() => toggle(t)}
              className={`rounded-lg px-3 py-2 text-sm font-bold active:scale-95 ${selected.includes(t) ? 'bg-indigo-500' : 'bg-slate-700 text-slate-300'}`}
            >
              {selected.includes(t) ? '✓ ' : ''}
              {t} <span className="font-normal opacity-70">{membersOf(t)}명</span>
            </button>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-400">
        팀을 고르면 그 팀 사람만 게임(명탐정·양세찬·그림·그림 릴레이·빙고·버저·줄줄이·미니게임)에 참가하고, 나머지 폰에는 응원 안내가 뜹니다. 투표·경품 추첨·점수판은 모두 참여합니다. 양세찬·그림 맞히기·그림 릴레이는 판을 시작하기 전에 정해 주세요(진행 중인 판의 참가자는 바뀌지 않음).
      </p>
    </section>
  );
}

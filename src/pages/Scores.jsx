import { useStore } from '../lib/socket.js';
import RankList from '../components/RankList.jsx';

export default function Scores() {
  const score = useStore('score');

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">🏅 점수판</h1>
      {!score ? (
        <p className="text-slate-400">서버에 연결하는 중…</p>
      ) : (
        <>
          {score.final && <FinalTeams teams={score.final} includeMembers={score.includeMembers} />}
          {score.teams.length > 0 && (
            <section className="card flex flex-col gap-2">
              <h2 className="font-bold">{score.final ? '팀 점수 (팀에 직접 준 점수)' : '팀 점수'}</h2>
              <RankList
                rows={score.teams.map((t) => ({
                  rank: t.rank,
                  label: `${t.name} (${t.members}명)`,
                  value: `${t.score}점`,
                  highlight: t.mine,
                }))}
              />
            </section>
          )}
          <section className="card flex flex-col gap-2">
            <h2 className="font-bold">개인 점수</h2>
            <RankList
              empty="아직 참가자가 없습니다."
              rows={score.players.map((p) => ({
                rank: p.rank,
                label: p.team ? `${p.name} (${p.team})` : p.name,
                face: p.face,
                value: `${p.score}점`,
                highlight: p.me,
              }))}
            />
          </section>
          <p className="text-center text-xs text-slate-500">초록색은 나와 우리 팀입니다.</p>
        </>
      )}
    </main>
  );
}

/** 진행자가 공개한 최종 팀 순위 (팀 점수 + 팀원 개인 점수 합계) */
function FinalTeams({ teams, includeMembers }) {
  const medal = ['🥇', '🥈', '🥉'];
  return (
    <section className="rounded-2xl bg-gradient-to-b from-amber-500 to-amber-700 p-4 text-slate-900">
      <h2 className="text-center text-xl font-black">🏆 최종 팀 순위</h2>
      <ol className="mt-3 flex flex-col gap-2">
        {teams.map((t) => (
          <li
            key={t.name}
            className={`flex items-center gap-3 rounded-xl p-3 ${t.mine ? 'bg-white ring-4 ring-emerald-500' : 'bg-white/80'}`}
          >
            <span className="w-10 shrink-0 text-center text-2xl font-black">{medal[t.rank - 1] ?? `${t.rank}등`}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-lg font-black">{t.name}</span>
              <span className="text-xs text-slate-600">
                {includeMembers ? `팀 점수 ${t.teamScore} + 개인 합계 ${t.memberScore}` : '팀 점수만 반영'} ({t.members}명)
              </span>
            </span>
            <span className="font-mono text-2xl font-black">{t.score}점</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

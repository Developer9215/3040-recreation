import { socket, useStore } from '../../lib/socket.js';
import { seconds } from '../../lib/screens.js';
import RankList from '../../components/RankList.jsx';
import ScoreHint from './ScoreHint.jsx';

const STATUS = {
  idle: '대기 중',
  waiting: '🔴 대기 화면 — 2~6초 안에 무작위로 초록색으로 바뀝니다',
  go: '🟢 초록색! 입력을 받는 중 (5초)',
  ended: '⏹ 라운드 종료',
};

export default function ReactionAdmin() {
  const reaction = useStore('reaction');
  if (!reaction) return null;
  const active = reaction.status === 'waiting' || reaction.status === 'go';

  return (
    <>
      <section className="grid grid-cols-2 gap-3">
        <button
          className="btn bg-emerald-600 py-6 text-lg"
          disabled={active}
          onClick={() => socket.emit('reaction:start')}
        >
          ▶ 라운드 시작
        </button>
        <button className="btn-danger py-6 text-lg" onClick={() => socket.emit('reaction:reset')}>
          ■ 중단 / 초기화
        </button>
      </section>
      <p className="text-center font-bold text-slate-300">{STATUS[reaction.status]}</p>

      <section className="card flex flex-col gap-2">
        <h2 className="font-bold">기록 (빠른 순)</h2>
        <RankList
          empty="아직 입력이 없습니다."
          rows={(reaction.results ?? []).map((r) => ({
            rank: r.rank,
            label: r.name,
            value: r.falseStart ? '실격' : `${seconds(r.ms)}초`,
            highlight: reaction.status === 'ended' && r.rank === 1,
            dim: r.falseStart,
          }))}
        />
      </section>
      <ScoreHint show={reaction.status === 'ended'} />
    </>
  );
}

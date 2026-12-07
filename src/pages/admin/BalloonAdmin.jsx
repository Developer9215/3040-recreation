// 풍선 버티기 진행 (docs/specs/balloon.md). 터지는 시각은 진행자에게도 보이지 않는다(범위만 고른다).
import { useState } from 'react';
import { socket, useStore } from '../../lib/socket.js';
import RankList from '../../components/RankList.jsx';
import ResultApply from './ResultApply.jsx';
import { confirmDialog } from '../../components/Dialog.jsx';

const RANGES = [
  { id: 'short', label: '짧게', desc: '5~12초' },
  { id: 'normal', label: '보통', desc: '8~20초' },
  { id: 'long', label: '길게', desc: '15~30초' },
];

export default function BalloonAdmin() {
  const b = useStore('balloon');
  const [range, setRange] = useState('normal');
  if (!b) return null;
  const inflating = b.status === 'inflating';
  const stopped = b.players.filter((p) => p.stopped).length;

  let statusText = `참가 받는 중 · 참가 ${b.count}명`;
  if (inflating) statusText = `🎈 ${b.round}판 진행 중 · 떠오른 사람 ${stopped}명 · 땅에 남은 사람 ${b.left}명`;
  if (b.status === 'popped') statusText = `💥 ${b.round}판 끝 (${b.popScore}점에서 펑!)`;

  const clear = async () => {
    if (await confirmDialog('참가자 목록을 모두 비울까요? 다음 판에 다시 [참가하기]를 눌러야 해요.', { title: '참가자 비우기', ok: '비우기', danger: true })) {
      socket.emit('balloon:clear');
    }
  };

  return (
    <>
      <section className="card flex flex-col gap-3">
        <h2 className="font-bold">터지는 시간 범위</h2>
        <div className="grid grid-cols-3 gap-2">
          {RANGES.map((r) => (
            <button
              key={r.id}
              disabled={inflating}
              onClick={() => setRange(r.id)}
              className={`btn flex-col px-1 py-2 ${range === r.id ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`}
            >
              <span className="font-black">{r.label}</span>
              <span className="text-xs">{r.desc}</span>
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-400">범위 안에서 무작위로 터집니다. 정확한 시각은 진행자 화면에도 보이지 않아요.</p>
      </section>

      <section className="grid grid-cols-2 gap-3">
        <button className="btn bg-emerald-600 py-6 text-lg" disabled={inflating || !b.count} onClick={() => socket.emit('balloon:start', range)}>
          ▶ {b.status === 'popped' ? '다음 판 시작' : '시작'}
        </button>
        <button className="btn-danger py-6 text-lg" onClick={() => socket.emit('balloon:reset')}>
          ■ {inflating ? '중단' : '참가 받기로'}
        </button>
      </section>
      <p className="text-center font-bold text-slate-300">{statusText}</p>
      {!b.count && <p className="text-center text-sm text-amber-300">참가자가 폰에서 [참가하기]를 눌러야 시작할 수 있어요.</p>}

      <section className="card flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="font-bold">{b.results ? '결과 (높은 점수 순)' : `참가자 ${b.count}명`}</h2>
          {!inflating && b.count > 0 && (
            <button className="text-sm text-slate-400 underline" onClick={clear}>
              참가자 비우기
            </button>
          )}
        </div>
        <RankList
          empty="아직 참가자가 없습니다."
          rows={
            b.results
              ? b.results.map((r) => ({ rank: r.rank, label: r.name, value: r.popped ? '펑! 0점' : `${r.score}점`, highlight: r.rank === 1, dim: r.popped }))
              : b.players.map((p) => ({ label: p.name, value: p.stopped ? `${p.score}점 🎈` : inflating ? '땅에서 버티는 중' : '' }))
          }
        />
      </section>
      <ResultApply game="balloon" />
    </>
  );
}

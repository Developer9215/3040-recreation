import { useEffect, useState } from 'react';
import { serverNow, socket, useStore } from '../../lib/socket.js';
import ScoreHint from './ScoreHint.jsx';
import RankList from '../../components/RankList.jsx';

const PRESETS = [5, 10, 20, 30];
const MODES = [
  { id: 'solo', label: '개인전' },
  { id: 'team', label: '팀전 (팀원 평균)' },
];

export default function TapAdmin() {
  const tap = useStore('tap');
  const [seconds, setSeconds] = useState('10');
  const [mode, setMode] = useState('solo');
  const [now, setNow] = useState(serverNow);
  const running = tap?.status === 'running';

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(serverNow()), 100);
    return () => clearInterval(timer);
  }, [running]);

  if (!tap) return null;

  const value = Number(seconds);
  const valid = Number.isInteger(value) && value >= 1 && value <= 300;
  const shownMode = tap.status === 'idle' ? mode : tap.mode; // 순위표는 실제 진행된 방식 기준

  let statusText = '대기 중';
  if (tap.status === 'ended') statusText = `⏹ ${tap.round}라운드 종료 (${tap.duration}초)`;
  if (running) {
    statusText =
      now < tap.startAt
        ? `카운트다운 ${Math.ceil((tap.startAt - now) / 1000)}`
        : `🟢 진행 중 — 남은 시간 ${Math.max(0, (tap.endAt - now) / 1000).toFixed(1)}초`;
  }

  return (
    <>
      <section className="card flex flex-col gap-3">
        <h2 className="font-bold">대결 방식</h2>
        <div className="grid grid-cols-2 gap-2">
          {MODES.map((m) => (
            <button
              key={m.id}
              className={`btn ${mode === m.id ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`}
              disabled={running}
              onClick={() => setMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-400">
          팀전은 팀원 평균 횟수로 겨룹니다. 팀을 입력하지 않은 참가자는 1인 팀으로 참가합니다.
        </p>

        <h2 className="font-bold">제한 시간(초)</h2>
        <div className="flex gap-2">
          <input
            className="input w-28 text-center"
            type="number"
            inputMode="numeric"
            min={1}
            max={300}
            value={seconds}
            disabled={running}
            onChange={(e) => setSeconds(e.target.value)}
          />
          {PRESETS.map((n) => (
            <button
              key={n}
              className={`btn flex-1 px-1 ${value === n ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`}
              disabled={running}
              onClick={() => setSeconds(String(n))}
            >
              {n}초
            </button>
          ))}
        </div>
        {!valid && <p className="text-sm text-rose-300">1~300 사이의 정수를 입력해 주세요.</p>}
      </section>

      <section className="grid grid-cols-2 gap-3">
        <button
          className="btn bg-emerald-600 py-6 text-lg"
          disabled={running || !valid}
          onClick={() => socket.emit('tap:start', value, mode)}
        >
          ▶ 시작 (3초 카운트다운)
        </button>
        <button className="btn-danger py-6 text-lg" onClick={() => socket.emit('tap:reset')}>
          ■ 중단 / 초기화
        </button>
      </section>
      <p className="text-center font-bold text-slate-300">{statusText}</p>

      <section className="card flex flex-col gap-2">
        <h2 className="font-bold">
          {shownMode === 'team' ? '팀 순위' : '순위'}{' '}
          <span className="text-sm font-normal text-slate-400">(참가자 {tap.players}명)</span>
        </h2>
        <RankList
          empty="아직 참가자가 없습니다."
          rows={(tap.ranking ?? []).map((e) => ({
            rank: e.rank,
            label: e.isTeam ? `${e.name} (${e.members}명)` : e.name,
            value: tap.mode === 'team' ? `평균 ${e.value} · 합계 ${e.total}` : e.value,
            highlight: tap.status === 'ended' && e.rank === 1,
            dim: e.connected === false,
          }))}
        />
      </section>
      <ScoreHint show={tap.status === 'ended'} />
    </>
  );
}

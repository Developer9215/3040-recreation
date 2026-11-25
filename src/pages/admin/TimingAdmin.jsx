import { useEffect, useState } from 'react';
import { serverNow, socket, useStore } from '../../lib/socket.js';
import ScoreHint from './ScoreHint.jsx';
import { seconds } from '../../lib/screens.js';
import RankList from '../../components/RankList.jsx';

const PRESETS = [5, 10, 15, 20];
const signed = (ms) => `${ms >= 0 ? '+' : '-'}${seconds(Math.abs(ms))}초`;

export default function TimingAdmin() {
  const timing = useStore('timing');
  const [target, setTarget] = useState('10');
  const [now, setNow] = useState(serverNow);
  const running = timing?.status === 'running';

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(serverNow()), 100);
    return () => clearInterval(timer);
  }, [running]);

  if (!timing) return null;

  const value = Number(target);
  const valid = Number.isInteger(value) && value >= 3 && value <= 60;

  let statusText = '대기 중';
  if (timing.status === 'ended') statusText = `⏹ ${timing.round}라운드 종료 (목표 ${timing.target}초)`;
  if (running) {
    const elapsed = now - timing.startAt;
    statusText =
      elapsed < 0
        ? `카운트다운 ${Math.ceil(-elapsed / 1000)}`
        : `🟢 진행 중 — ${(elapsed / 1000).toFixed(1)}초 경과 (목표 ${timing.target}초) · ${timing.count}명 완료`;
  }

  return (
    <>
      <section className="card flex flex-col gap-3">
        <h2 className="font-bold">목표 시간(초)</h2>
        <div className="flex gap-2">
          <input
            className="input w-28 text-center"
            type="number"
            inputMode="numeric"
            min={3}
            max={60}
            value={target}
            disabled={running}
            onChange={(e) => setTarget(e.target.value)}
          />
          {PRESETS.map((n) => (
            <button
              key={n}
              className={`btn flex-1 px-1 ${value === n ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`}
              disabled={running}
              onClick={() => setTarget(String(n))}
            >
              {n}초
            </button>
          ))}
        </div>
        {!valid && <p className="text-sm text-rose-300">3~60 사이의 정수를 입력해 주세요.</p>}
        <p className="text-xs text-slate-400">
          참가자 화면의 타이머는 처음 3초만 보이고 가려집니다. 목표 시간의 2배가 지나면 자동으로 종료됩니다.
        </p>
      </section>

      <section className="grid grid-cols-3 gap-3">
        <button
          className="btn bg-emerald-600 py-6"
          disabled={running || !valid}
          onClick={() => socket.emit('timing:start', value)}
        >
          ▶ 시작
        </button>
        <button className="btn bg-amber-500 py-6 text-slate-900" disabled={!running} onClick={() => socket.emit('timing:end')}>
          📣 결과 공개
        </button>
        <button className="btn-danger py-6" onClick={() => socket.emit('timing:reset')}>
          ■ 초기화
        </button>
      </section>
      <p className="text-center font-bold text-slate-300">{statusText}</p>

      <section className="card flex flex-col gap-2">
        <h2 className="font-bold">기록 (목표에 가까운 순)</h2>
        <RankList
          empty="아직 기록이 없습니다."
          rows={(timing.results ?? []).map((r) => ({
            rank: r.rank,
            label: r.name,
            value: `${seconds(r.ms)}초 (${signed(r.diff)})`,
            highlight: timing.status === 'ended' && r.rank === 1,
          }))}
        />
      </section>
      <ScoreHint show={timing.status === 'ended'} />
    </>
  );
}

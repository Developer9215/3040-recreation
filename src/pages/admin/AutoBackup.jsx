// 진행자 폰 자동 백업.
// 무료 호스팅은 서버가 재시작되면 저장 파일까지 사라진다. 그래서 진행자 화면이 열려 있는 동안
// 서버 상태(참가자·팀, 점수·기록, 빙고, 투표 질문, 줄줄이 진행 표시, 추첨 당첨 기록)를 이 기기(localStorage)에 계속 저장해 두고,
// 서버가 빈 상태로 다시 켜진 것을 알아채면 복구 안내를 띄운다.
// 복구 여부를 정하기 전에는 저장을 멈춰, 빈 서버 상태가 좋은 백업을 덮어쓰지 않게 한다.
import { useEffect, useRef, useState } from 'react';
import { socket, useStore } from '../../lib/socket.js';

const KEY = 'adminBackup';
const DEBOUNCE_MS = 1500; // 상태가 바뀌고 잠시 뒤 저장
const INTERVAL_MS = 30000; // 바뀐 게 없어도 주기적으로 저장

const readBackup = () => {
  try {
    const b = JSON.parse(localStorage.getItem(KEY));
    return b && typeof b.bootId === 'string' && b.data ? b : null;
  } catch {
    return null;
  }
};

/** 백업 안에 되살릴 만한 내용이 있는지와 요약 */
function summarize(data) {
  const games = data?.games ?? {};
  const named = (data?.profiles ?? []).filter(([, p]) => p?.name).length;
  const teams = (games.score?.teams ?? []).length;
  const logs = (games.score?.log ?? []).length;
  const draws = (games.draw?.history ?? []).length;
  return { named, teams, logs, draws, any: named + teams + logs + draws > 0 };
}

const timeOf = (at) => new Date(at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** server: admin:join 응답의 { bootId, startedEmpty }. 서버가 다시 켜지면 bootId가 바뀐다(이 컴포넌트는 bootId를 key로 새로 만든다). */
export default function AutoBackup({ server }) {
  const [stored, setStored] = useState(readBackup);
  const [decided, setDecided] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const bootRef = useRef(server.bootId);

  const summary = stored ? summarize(stored.data) : null;
  // 서버가 빈 상태로 새로 켜졌고, 이 기기에 이전 서버의 백업이 있으면 복구 여부를 먼저 묻는다
  const needsDecision = server.startedEmpty && stored && stored.bootId !== server.bootId && summary.any && !decided;

  // 상태 변화 감지용 (값 자체는 쓰지 않음)
  const score = useStore('score');
  const draw = useStore('draw');
  const bingo = useStore('bingo');
  const relay = useStore('relay');
  const poll = useStore('poll');

  useEffect(() => {
    if (needsDecision) return;
    let cancelled = false;
    const save = () =>
      socket
        .timeout(5000)
        .emitWithAck('backup:get')
        .then((res) => {
          // 그사이 서버가 재시작되었으면(다른 bootId) 저장하지 않는다
          if (cancelled || !res || res.bootId !== bootRef.current) return;
          try {
            localStorage.setItem(KEY, JSON.stringify(res));
            setStored(res);
            setError('');
          } catch {
            setError('이 브라우저에서는 자동 백업을 저장할 수 없습니다(개인정보 보호 모드 등). 일반 모드로 열어 주세요.');
          }
        })
        .catch(() => {});
    const debounce = setTimeout(save, DEBOUNCE_MS);
    const timer = setInterval(save, INTERVAL_MS);
    return () => {
      cancelled = true;
      clearTimeout(debounce);
      clearInterval(timer);
    };
  }, [needsDecision, score, draw, bingo, relay, poll]);

  const restore = async () => {
    if (!window.confirm('이 폰에 저장된 백업으로 서버 상태를 되돌릴까요? 서버가 다시 켜진 뒤에 새로 준 점수는 사라집니다.')) return;
    setBusy(true);
    const res = await socket.timeout(10000).emitWithAck('backup:restore', stored.data).catch(() => null);
    setBusy(false);
    if (res?.ok) setDecided(true);
    else setError(res?.error ?? '복구하지 못했습니다. 연결 상태를 확인하고 다시 눌러 주세요.');
  };

  const skip = () => {
    if (window.confirm('백업을 쓰지 않고 지금 서버 상태로 새로 시작할까요? 이 폰의 이전 백업은 새 상태로 덮어써집니다.')) setDecided(true);
  };

  if (needsDecision) {
    return (
      <section className="card flex flex-col gap-3 ring-2 ring-amber-400">
        <h2 className="font-bold text-amber-300">⚠️ 서버가 다시 켜져서 데이터가 비어 있습니다</h2>
        <p className="text-sm">
          이 폰에 <b>{timeOf(stored.at)}</b>에 자동 저장된 백업이 있습니다.
          <br />
          참가자 {summary.named}명 · 점수 받은 팀 {summary.teams}개 · 점수 기록 {summary.logs}개 · 추첨 기록 {summary.draws}개
        </p>
        {error && <p className="rounded-lg bg-rose-900/60 p-2 text-sm text-rose-100">{error}</p>}
        <button className="btn bg-amber-400 py-4 text-lg text-slate-900" disabled={busy} onClick={restore}>
          {busy ? '복구하는 중…' : '💾 이 백업으로 복구'}
        </button>
        <button className="text-sm text-slate-400 underline" onClick={skip}>
          복구하지 않고 새로 시작
        </button>
        <p className="text-xs text-slate-400">진행 중이던 게임 한 판(빙고 제외)은 되살릴 수 없습니다. 점수와 참가자 정보가 복구됩니다.</p>
      </section>
    );
  }

  return (
    <p className={`-mb-2 text-right text-xs ${error ? 'text-rose-300' : 'text-slate-500'}`}>
      {error || (stored?.bootId === server.bootId ? `💾 자동 백업: 이 폰에 ${timeOf(stored.at)} 저장됨` : '💾 자동 백업 준비 중…')}
    </p>
  );
}

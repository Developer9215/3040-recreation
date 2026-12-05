// 게임 결과를 점수판에 한 번에 넣기 + 배점 설정 (서버 points.js).
// 결과가 없을 때는 배점만 보여 주고, 결과가 나오면 사람·팀별 내역과 [점수판에 일괄 반영] 버튼을 보여 준다.
import { useState } from 'react';
import { socket, useStore } from '../../lib/socket.js';
import { alertDialog, confirmDialog } from '../../components/Dialog.jsx';

// 배점 항목 이름 (순위 배점 게임은 ranks)
const FIELDS = {
  sketch: [
    ['solve', '정답 (맞힌 사람·팀전은 그 팀)'],
    ['draw', '출제 (그린 사람, 개인전만)'],
  ],
  guess: [
    ['solve', '정답 (맞힌 사람)'],
    ['write', '출제 (제시어를 정해 준 사람)'],
  ],
  relay: [['win', '성공한 팀']],
  chain: [['success', '전달 성공 (스케치북 1권당, 그 팀)']],
};
const MAX_RANKS = 5;

/** 배점 한 줄 요약 */
export function ruleText(game, rule) {
  if (!rule) return '';
  if (rule.ranks) return rule.ranks.map((p, i) => `${i + 1}등 ${p}점`).join(' · ');
  return (FIELDS[game] ?? []).map(([key, label]) => `${label.split(' ')[0]} ${rule[key]}점`).join(' · ');
}

/** 결과 한 줄의 내역: "출제 5점(1개) · 정답 20점(2개)" */
export const partsText = (parts) =>
  parts
    .filter((p) => p.count || p.points)
    .map((p) => (p.label.endsWith('등') ? p.label : `${p.label} ${p.points}점(${p.count}개)`))
    .join(' · ') || '-';

/** compact: 결과는 보이지 않고 배점만 (게임 시작 전) */
export default function ResultApply({ game, compact = false }) {
  const points = useStore('points');
  const state = useStore(game);
  const [editing, setEditing] = useState(false);
  const rule = points?.rules?.[game];
  if (!rule || !state) return null;
  const result = compact ? null : state.result;
  const rows = result?.rows ?? [];
  const given = rows.filter((r) => r.total);
  const sum = given.reduce((a, r) => a + r.total, 0);

  const apply = async () => {
    const ok = await confirmDialog(given.map((r) => `${r.name} +${r.total}점`).join('\n'), {
      title: `${result.title} 결과를 점수판에 넣을까요? (${given.length}${given.some((r) => r.kind === 'team') ? '팀·명' : '명'}, 합계 ${sum}점)`,
      ok: '📥 반영',
    });
    if (!ok) return;
    const res = await socket.timeout(5000).emitWithAck('points:apply', game).catch(() => null);
    if (!res?.ok) alertDialog(res?.error ?? '반영하지 못했어요. 다시 눌러 주세요.');
  };
  const undo = async () => {
    const ok = await confirmDialog('이 결과로 넣은 점수를 점수판에서 모두 뺍니다.', { title: '일괄 반영을 취소할까요?', ok: '반영 취소', danger: true });
    if (!ok) return;
    const res = await socket.timeout(5000).emitWithAck('points:undo', game).catch(() => null);
    if (!res?.ok) alertDialog(res?.error ?? '취소하지 못했어요.');
  };

  return (
    <section className="card flex flex-col gap-3 ring-1 ring-amber-400/40">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">🏅 점수판 반영</h2>
        {!editing && (
          <button className="text-xs text-slate-400 underline" onClick={() => setEditing(true)}>
            배점 바꾸기
          </button>
        )}
      </div>
      {editing ? (
        <RuleEditor game={game} rule={rule} defaults={points.defaults?.[game]} onDone={() => setEditing(false)} />
      ) : (
        <p className="text-sm text-slate-300">배점: {ruleText(game, rule)}</p>
      )}

      {result ? (
        <>
          <ol className="flex flex-col gap-1">
            {rows.map((r, i) => (
              <li key={i} className={`flex items-center gap-2 rounded-lg px-3 py-2 ${r.total ? 'bg-slate-700/60' : 'bg-slate-900 text-slate-500'}`}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">
                    {r.kind === 'team' && <span className="mr-1 rounded bg-indigo-600 px-1 text-xs">팀</span>}
                    {r.name}
                  </span>
                  <span className="block text-xs text-slate-400">{partsText(r.parts)}</span>
                </span>
                <span className="shrink-0 font-mono text-lg font-black">{r.total ? `+${r.total}` : 0}</span>
              </li>
            ))}
          </ol>
          {state.resultApplied ? (
            <div className={`flex flex-col gap-2 rounded-xl p-3 ${state.resultApplied === 'changed' ? 'bg-rose-900/60' : 'bg-emerald-900/60'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`font-bold ${state.resultApplied === 'changed' ? 'text-rose-200' : 'text-emerald-200'}`}>
                  {state.resultApplied === 'changed' ? '⚠ 반영한 뒤에 결과가 바뀌었어요' : '✅ 점수판에 반영했어요'}
                </span>
                <button className="shrink-0 text-sm text-slate-300 underline" onClick={undo}>
                  ↶ 반영 취소
                </button>
              </div>
              {state.resultApplied === 'changed' && <p className="text-xs text-rose-100">[반영 취소]를 누른 뒤 다시 반영하면 바뀐 결과로 들어가요.</p>}
            </div>
          ) : (
            <button className="btn bg-amber-400 py-4 text-lg text-slate-900" disabled={!given.length} onClick={apply}>
              📥 점수판에 일괄 반영 {given.length > 0 && `(합계 ${sum}점)`}
            </button>
          )}
          <p className="text-xs text-slate-400">반영한 점수는 점수판 기록에 남고, 위 ⚡ 빠른 점수로 따로 더 줄 수도 있어요.</p>
        </>
      ) : (
        !compact && <p className="text-xs text-slate-400">게임이 끝나면 결과가 여기에 나오고, 한 번에 점수판에 넣을 수 있어요.</p>
      )}
    </section>
  );
}

function RuleEditor({ game, rule, defaults, onDone }) {
  const [draft, setDraft] = useState(() => (rule.ranks ? { ranks: rule.ranks.map(String) } : Object.fromEntries(Object.entries(rule).map(([k, v]) => [k, String(v)]))));
  const [error, setError] = useState('');

  const save = async () => {
    const input = draft.ranks ? { ranks: draft.ranks.map(Number) } : Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, Number(v)]));
    const res = await socket.timeout(5000).emitWithAck('points:set', game, input).catch(() => null);
    if (!res?.ok) return setError(res?.error ?? '저장하지 못했어요.');
    onDone();
  };
  const num = (value, onChange, label) => (
    <label className="flex items-center gap-2">
      <span className="min-w-0 flex-1 text-sm">{label}</span>
      <input className="input w-24 py-1 text-right" inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, ''))} />
      <span className="text-sm text-slate-400">점</span>
    </label>
  );

  return (
    <div className="flex flex-col gap-2 rounded-xl bg-slate-900 p-3">
      {draft.ranks ? (
        <>
          {draft.ranks.map((v, i) => (
            <div key={i}>{num(v, (nv) => setDraft({ ranks: draft.ranks.map((x, j) => (j === i ? nv : x)) }), `${i + 1}등`)}</div>
          ))}
          <div className="flex gap-2 text-sm">
            {draft.ranks.length < MAX_RANKS && (
              <button className="underline" onClick={() => setDraft({ ranks: [...draft.ranks, '0'] })}>
                + 순위 추가
              </button>
            )}
            {draft.ranks.length > 1 && (
              <button className="text-slate-400 underline" onClick={() => setDraft({ ranks: draft.ranks.slice(0, -1) })}>
                − 마지막 순위 빼기
              </button>
            )}
          </div>
        </>
      ) : (
        (FIELDS[game] ?? []).map(([key, label]) => <div key={key}>{num(draft[key], (nv) => setDraft({ ...draft, [key]: nv }), label)}</div>)
      )}
      {error && <p className="text-sm text-rose-300">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-ghost flex-1 py-2" onClick={onDone}>
          취소
        </button>
        {defaults && (
          <button className="btn-ghost py-2 text-sm" onClick={() => setDraft(defaults.ranks ? { ranks: defaults.ranks.map(String) } : Object.fromEntries(Object.entries(defaults).map(([k, v]) => [k, String(v)])))}>
            기본값
          </button>
        )}
        <button className="btn-primary flex-1 py-2" onClick={save}>
          저장
        </button>
      </div>
    </div>
  );
}

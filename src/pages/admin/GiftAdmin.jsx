// 선물교환식 진행: 단계(힌트 받기 → 고르기 → 끝), 폰에서 고르기 열기/닫기, 보낸 사람 공개 여부, 선물 목록 관리(대신 골라 주기·취소·힌트 수정·삭제).
import { useState } from 'react';
import { socket, useStore } from '../../lib/socket.js';
import { confirmDialog } from '../../components/Dialog.jsx';

const STEPS = [
  { id: 'collect', label: '① 힌트 받기' },
  { id: 'pick', label: '② 고르기' },
  { id: 'done', label: '③ 끝' },
];

export default function GiftAdmin() {
  const gift = useStore('gift');
  if (!gift) return <p className="text-slate-400">불러오는 중…</p>;
  const { status, showOwner, previewHints, pickOpen, autoClose, total, pickedCount, waiting = [], unregistered = [] } = gift;
  const setStatus = async (id) => {
    if (id === 'collect' && status !== 'collect' && !(await confirmDialog('고른 결과는 그대로 남습니다.', { title: '힌트 받기로 돌아갈까요?' }))) return;
    socket.emit('gift:status', id);
  };
  const reset = async () => {
    if (await confirmDialog('선물 목록과 고른 결과를 모두 지우고 처음부터 합니다.', { title: '선물교환을 초기화할까요?', ok: '초기화', danger: true })) socket.emit('gift:reset');
  };

  return (
    <>
      <section className="card flex flex-col gap-3">
        <h2 className="font-bold">진행 단계</h2>
        <div className="grid grid-cols-3 gap-2">
          {STEPS.map((s) => (
            <button
              key={s.id}
              className={`btn px-1 ${status === s.id ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`}
              onClick={() => setStatus(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <p className="text-sm text-slate-400">
          {status === 'collect' && '참가자가 폰의 [선물교환] 화면에서 힌트를 적으면 선물 번호가 나옵니다. 선물에 그 번호를 붙여 두게 해 주세요.'}
          {status === 'pick' && '고르는 순서는 현장에서 정해 주세요(나이순, 시계 방향 등). 한 사람을 부르고 아래 [📱 폰에서 고르기 열기]를 누르면, 그 사람이 폰에서 선물을 고르고 보드에 크게 나옵니다.'}
          {status === 'done' && '참가자 폰에서 더 고를 수 없습니다.'}
        </p>
        {status === 'pick' && (
          <div className={`flex flex-col gap-2 rounded-xl p-3 ${pickOpen ? 'bg-emerald-900/60 ring-2 ring-emerald-400' : 'bg-slate-900'}`}>
            <button className={`btn py-5 text-lg ${pickOpen ? 'bg-slate-700' : 'bg-emerald-600'}`} onClick={() => socket.emit('gift:pickOpen', !pickOpen)}>
              {pickOpen ? '🔒 폰에서 고르기 닫기' : '📱 폰에서 고르기 열기'}
            </button>
            <p className={`text-center text-sm font-bold ${pickOpen ? 'text-emerald-300' : 'text-slate-400'}`}>
              {pickOpen ? '🟢 열림 — 아직 안 고른 사람이 폰에서 고를 수 있어요' : '⚪ 닫힘 — 폰에서 고를 수 없어요 (보기만 가능)'}
            </p>
            <label className="flex items-center gap-3">
              <input type="checkbox" className="h-5 w-5" checked={autoClose} onChange={(e) => socket.emit('gift:autoClose', e.target.checked)} />
              <span className="text-sm">한 명이 고르면 자동으로 닫기 <span className="text-xs text-slate-400">(끄면 닫을 때까지 여러 명이 고를 수 있어요)</span></span>
            </label>
          </div>
        )}
        <label className="flex items-center gap-3 rounded-xl bg-slate-900 p-3">
          <input type="checkbox" className="h-6 w-6" checked={showOwner} onChange={(e) => socket.emit('gift:showOwner', e.target.checked)} />
          <span>
            <span className="block font-bold">보낸 사람 공개</span>
            <span className="block text-xs text-slate-400">끄면 보드·참가자 폰에 누구의 선물인지 보이지 않습니다(진행자 화면에는 항상 보임). 언제든 바꿀 수 있어요.</span>
          </span>
        </label>
        {status === 'collect' && (
          <label className="flex items-center gap-3 rounded-xl bg-slate-900 p-3">
            <input type="checkbox" className="h-6 w-6" checked={previewHints} onChange={(e) => socket.emit('gift:previewHints', e.target.checked)} />
            <span>
              <span className="block font-bold">등록 중에도 힌트 목록 보이기</span>
              <span className="block text-xs text-slate-400">
                끄면(기본) 힌트 받는 동안 보드·참가자 폰에 다른 사람의 힌트와 목록이 보이지 않고 개수만 보입니다. 누가 방금 적었는지로 선물 주인을 짐작하지 못하게 해요. [② 고르기]부터는 항상 보입니다.
              </span>
            </span>
          </label>
        )}
        <p className="text-center font-bold">
          선물 {total}개 · 고른 선물 {pickedCount}개 · 남은 사람 {waiting.length}명
        </p>
        {status === 'pick' && waiting.length > 0 && (
          <p className="text-sm text-slate-300">
            아직 안 고른 사람: <span className="text-amber-200">{waiting.map((w) => w.name).join(', ')}</span>
          </p>
        )}
      </section>

      <section className="card flex flex-col gap-2">
        <h2 className="font-bold">선물 목록</h2>
        {gift.gifts.length === 0 && <p className="text-sm text-slate-400">아직 등록된 선물이 없습니다.</p>}
        {gift.gifts.map((g) => (
          <GiftRow key={g.no} g={g} admin={gift.adminGifts.find((a) => a.no === g.no)} waiting={waiting} />
        ))}
      </section>

      {unregistered.length > 0 && (
        <section className="card flex flex-col gap-2">
          <h2 className="font-bold">선물을 등록하지 않은 참가자 {unregistered.length}명</h2>
          <p className="text-sm text-slate-300">{unregistered.map((p) => `${p.name}${p.connected ? '' : '(접속 끊김)'}`).join(', ')}</p>
          <p className="text-xs text-slate-400">선물을 등록한 사람만 고를 수 있습니다. 힌트는 각자 폰에서 등록합니다.</p>
        </section>
      )}

      <button
        className="btn bg-rose-900 text-rose-100"
        onClick={reset}
      >
        전체 초기화
      </button>
    </>
  );
}

function GiftRow({ g, admin, waiting }) {
  const [editing, setEditing] = useState(false);
  const [hint, setHint] = useState(g.hint);
  const [picker, setPicker] = useState('');
  const [error, setError] = useState('');
  const candidates = waiting.filter((w) => w.id !== admin?.ownerId);

  const saveHint = async () => {
    const res = await socket.timeout(5000).emitWithAck('gift:editHint', g.no, hint).catch(() => null);
    if (res?.ok) setEditing(false);
    setError(res?.ok ? '' : (res?.error ?? '저장하지 못했습니다.'));
  };
  const assign = async () => {
    const res = await socket.timeout(5000).emitWithAck('gift:assign', g.no, picker).catch(() => null);
    setError(res?.ok ? '' : (res?.error ?? '처리하지 못했습니다.'));
    if (res?.ok) setPicker('');
  };

  return (
    <div className={`flex flex-col gap-2 rounded-xl p-3 ${g.picker ? 'bg-slate-900' : 'bg-slate-700'}`}>
      <div className="flex items-start gap-2">
        <span className="shrink-0 text-xl font-black">{g.no}번</span>
        <span className="min-w-0 flex-1">
          {editing ? (
            <span className="flex gap-2">
              <input className="input min-w-0 flex-1 py-1" value={hint} maxLength={60} onChange={(e) => setHint(e.target.value)} />
              <button className="btn-primary shrink-0 px-3 py-1" onClick={saveHint}>
                저장
              </button>
            </span>
          ) : (
            <span className="block">{g.hint}</span>
          )}
          <span className="block text-xs text-slate-400">
            보낸 사람: {g.owner}
            {admin && !admin.connected && ' (접속 끊김)'}
          </span>
        </span>
        {!editing && (
          <button
            className="shrink-0 text-xs text-slate-400 underline"
            onClick={() => {
              setHint(g.hint);
              setEditing(true);
            }}
          >
            수정
          </button>
        )}
      </div>
      {g.picker ? (
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-emerald-300">→ {g.picker}</span>
          <button
            className="rounded-lg bg-slate-700 px-2 py-1 text-xs"
            onClick={async () => (await confirmDialog(`${g.picker}님이 고른 것이 취소되고 다시 고를 수 있는 선물이 됩니다.`, { title: `${g.no}번 선물 고른 것을 취소할까요?` })) && socket.emit('gift:unpick', g.no)}
          >
            ↶ 고른 것 취소
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <select className="input min-w-0 flex-1 py-1 text-sm" value={picker} onChange={(e) => setPicker(e.target.value)}>
            <option value="">대신 골라 줄 사람…</option>
            {candidates.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <button className="btn shrink-0 bg-indigo-600 px-3 py-1 text-sm" disabled={!picker} onClick={assign}>
            주기
          </button>
          <button
            className="shrink-0 text-xs text-rose-300 underline"
            onClick={async () => (await confirmDialog(`💬 ${g.hint}`, { title: `${g.no}번 선물을 목록에서 지울까요?`, ok: '삭제', danger: true })) && socket.emit('gift:remove', g.no)}
          >
            삭제
          </button>
        </div>
      )}
      {error && <p className="text-sm text-rose-300">{error}</p>}
    </div>
  );
}

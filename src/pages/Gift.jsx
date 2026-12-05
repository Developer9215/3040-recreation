// 선물교환식 (참가자 폰): 내 선물 힌트 적기 → 진행자가 고르기를 열면 다른 사람의 선물 상자를 하나 고른다.
import { useEffect, useRef, useState } from 'react';
import { socket, useStore } from '../lib/socket.js';
import { NameGate } from '../components/NameForm.jsx';
import Confetti from '../components/Confetti.jsx';
import GiftCard, { Snow, paperOf } from '../components/GiftCard.jsx';
import { alertDialog, confirmDialog } from '../components/Dialog.jsx';

const MAX_HINT = 60;

export default function Gift() {
  return (
    <main className="relative mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <Snow count={24} />
      <header className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-rose-700 via-red-600 to-emerald-700 p-4 text-center shadow-lg">
        <p className="text-xs tracking-widest text-rose-100">🎄 MERRY GIFT EXCHANGE 🎄</p>
        <h1 className="mt-1 text-2xl font-black">🎁 선물교환식</h1>
      </header>
      <NameGate>
        <GiftGame />
      </NameGate>
    </main>
  );
}

function GiftGame() {
  const gift = useStore('gift');
  if (!gift) return <p className="text-slate-400">서버에 연결하는 중…</p>;
  const { status, me } = gift;

  return (
    <>
      {status === 'collect' && <HintForm me={me} />}
      {status !== 'collect' && <MyGift gift={gift} />}
      {status === 'pick' && <PickBanner gift={gift} />}
      {status === 'done' && (
        <section className="card text-center">
          <p className="text-4xl">🎉</p>
          <p className="mt-2 text-lg font-bold">선물교환이 끝났어요! 메리 크리스마스!</p>
        </section>
      )}
      <GiftGrid gift={gift} />
      <PickedPopup gift={gift} />
    </>
  );
}

/** 힌트 받기 단계: 내 선물 힌트 적기·고치기 */
function HintForm({ me }) {
  const [text, setText] = useState(me.hint);
  const [editing, setEditing] = useState(!me.no);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const res = await socket.timeout(5000).emitWithAck('gift:hint', text).catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError(res?.error ?? '등록하지 못했어요. 다시 눌러 주세요.');
    setError('');
    setEditing(false);
  };
  const withdraw = async () => {
    if (!(await confirmDialog('적어 둔 힌트가 지워지고 선물 번호도 없어져요.', { title: '내 선물 등록을 취소할까요?', ok: '등록 취소', danger: true }))) return;
    await socket.timeout(5000).emitWithAck('gift:withdraw').catch(() => null);
    setText('');
    setEditing(true);
  };

  if (me.no && !editing) {
    return (
      <section className="card flex flex-col gap-3">
        <MyNumber no={me.no} />
        <p className="gift-tag p-3 text-lg">💬 {me.hint}</p>
        <div className="flex gap-2">
          <button
            className="btn flex-1 bg-slate-700"
            onClick={() => {
              setText(me.hint);
              setEditing(true);
            }}
          >
            ✏️ 힌트 고치기
          </button>
          <button className="btn bg-slate-800 text-sm text-slate-400" onClick={withdraw}>
            등록 취소
          </button>
        </div>
      </section>
    );
  }

  return (
    <form className="card flex flex-col gap-3" onSubmit={submit}>
      <h2 className="font-bold">🎀 내가 준비한 선물의 힌트</h2>
      <p className="text-sm text-slate-400">무엇인지 바로 알 수는 없게, 궁금해지도록 적어 주세요. 예: "추운 겨울 출근길의 친구", "매일 아침 함께해요"</p>
      <textarea
        className="input min-h-24 resize-none text-lg"
        value={text}
        maxLength={MAX_HINT}
        onChange={(e) => setText(e.target.value)}
        placeholder="선물 힌트"
      />
      <p className="text-right text-xs text-slate-500">
        {[...text].length}/{MAX_HINT}
      </p>
      {error && <p className="text-sm text-rose-300">{error}</p>}
      <button className="btn-primary py-4 text-lg" disabled={busy || !text.trim()}>
        {me.no ? '힌트 고치기' : '🎁 선물 등록하기'}
      </button>
    </form>
  );
}

/** 내 선물 번호: 선물 상자 모양 */
function MyNumber({ no }) {
  return (
    <div style={paperOf(no)} className="gift-box p-4 pt-2 text-center">
      <p className="text-4xl">🎀</p>
      <div className="gift-tag mx-auto mt-1 max-w-56 p-3">
        <p className="text-sm font-bold">내 선물 번호</p>
        <p className="text-6xl font-black">{no}번</p>
        <p className="mt-1 text-sm font-bold">선물에 {no}번이라고 적어 붙여 주세요</p>
      </div>
    </div>
  );
}

/** 고르기·끝 단계: 내가 고른 선물과 내 선물을 가져간 사람 */
function MyGift({ gift }) {
  const { me, gifts } = gift;
  const picked = gifts.find((g) => g.pickedByMe);
  return (
    <section className="card flex flex-col gap-3">
      {picked ? (
        <>
          <p className="text-center font-bold text-emerald-300">🎉 내가 고른 선물 · 앞에서 {picked.no}번 선물을 가져가세요</p>
          <GiftCard g={{ ...picked, picker: null }} size="lg" />
        </>
      ) : !me.no ? (
        <p className="text-sm text-amber-200">선물을 등록하지 않아 고를 수 없어요. 진행자에게 말해 주세요.</p>
      ) : null}
      {me.no && (
        <p className="text-sm text-slate-300">
          내 선물: <b>{me.no}번</b> {me.myGiftPicker ? <>→ <b className="text-emerald-300">{me.myGiftPicker}</b>님이 가져갔어요</> : '· 아직 아무도 고르지 않았어요'}
        </p>
      )}
    </section>
  );
}

/** 고르기 단계 안내: 지금 고를 수 있는지 */
function PickBanner({ gift }) {
  const { me } = gift;
  if (!me.no || me.picked) return null;
  if (me.canPick) {
    return (
      <section className="animate-[pop-in_0.4s_ease-out] rounded-2xl bg-amber-400 p-4 text-center text-slate-900 shadow-lg">
        <p className="text-2xl font-black">🎁 지금 선물을 고를 수 있어요!</p>
        <p className="text-sm font-bold">진행자가 부른 분이 아래에서 마음에 드는 선물을 눌러 주세요</p>
      </section>
    );
  }
  return (
    <section className="rounded-2xl bg-slate-800 p-4 text-center">
      <p className="text-3xl">⏳</p>
      <p className="font-bold">진행자가 부르면 고를 수 있어요</p>
      <p className="text-sm text-slate-400">그동안 힌트를 보며 어떤 선물을 고를지 생각해 두세요!</p>
    </section>
  );
}

/** 선물 상자 목록. 고를 수 있을 때는 눌러서 고른다 */
function GiftGrid({ gift }) {
  const [busy, setBusy] = useState(false);
  if (gift.listHidden) {
    return (
      <section className="card text-center">
        <p className="text-3xl">🤫</p>
        <p className="mt-1 font-bold">지금까지 선물 {gift.total}개가 등록됐어요</p>
        <p className="mt-2 text-2xl tracking-widest">{'🎁'.repeat(Math.min(gift.total, 30))}</p>
        <p className="mt-1 text-sm text-slate-400">다른 분들의 힌트는 모두 등록한 뒤에 공개돼요.</p>
      </section>
    );
  }
  if (!gift.gifts.length) return <p className="text-center text-sm text-slate-400">아직 등록된 선물이 없어요.</p>;

  const canPick = gift.me.canPick;
  const pick = async (g) => {
    const ok = await confirmDialog(`💬 ${g.hint}`, { title: `🎁 ${g.no}번 선물을 고를까요?`, ok: '이 선물로!' });
    if (!ok) return;
    setBusy(true);
    const res = await socket.timeout(5000).emitWithAck('gift:pick', g.no).catch(() => null);
    setBusy(false);
    if (!res?.ok) alertDialog(res?.error ?? '고르지 못했어요. 다시 눌러 주세요.');
  };
  // 고를 수 있을 때는 남은 선물을 앞에
  const list = canPick ? [...gift.gifts].sort((a, b) => !!a.picker - !!b.picker || a.no - b.no) : gift.gifts;

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-bold">
        🎄 선물 {gift.total}개 {gift.status !== 'collect' && <span className="text-sm font-normal text-slate-400">· 남은 선물 {gift.total - gift.pickedCount}개</span>}
      </h2>
      <div className="grid grid-cols-2 gap-3">
        {list.map((g) => (
          <GiftCard key={g.no} g={g} size="sm" onPick={canPick && !g.picker && !g.mine ? () => pick(g) : undefined} disabled={busy} />
        ))}
      </div>
    </section>
  );
}

/** 내가 선물을 고른 순간 축하 팝업 (탭하면 닫힘) */
function PickedPopup({ gift }) {
  const picked = gift.gifts.find((g) => g.pickedByMe);
  const prev = useRef(picked?.no ?? null);
  const [show, setShow] = useState(null);
  useEffect(() => {
    if (picked && prev.current !== picked.no) setShow(picked);
    prev.current = picked?.no ?? null;
  }, [picked]);
  if (!show) return null;
  return (
    <>
      <Confetti />
      <button type="button" className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-6" onClick={() => setShow(null)}>
        <div className="w-full max-w-sm animate-[pop-in_0.5s_ease-out]">
          <p className="mb-3 text-center text-3xl font-black text-amber-300">🎉 선물을 골랐어요!</p>
          <GiftCard g={{ ...show, picker: null }} size="lg" />
          <p className="mt-3 text-center font-bold">앞에서 {show.no}번 선물을 가져가세요 · 탭해서 닫기</p>
        </div>
      </button>
    </>
  );
}

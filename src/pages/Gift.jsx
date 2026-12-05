// 선물교환식 (참가자 폰): 내 선물 힌트 적기 → 고르기가 열리면 다른 사람의 힌트 카드를 하나 고른다.
import { useState } from 'react';
import { socket, useStore } from '../lib/socket.js';
import { NameGate } from '../components/NameForm.jsx';
import { Center } from '../components/RankList.jsx';

const MAX_HINT = 60;

export default function Gift() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">🎀 선물교환식</h1>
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
      {status === 'pick' && <PickArea gift={gift} />}
      {status === 'done' && (
        <Center className="card">
          <p className="text-4xl">🎉</p>
          <p className="mt-2 text-lg font-bold">선물교환이 끝났어요!</p>
        </Center>
      )}
      <GiftList gift={gift} />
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
    if (!window.confirm('내 선물 등록을 취소할까요?')) return;
    await socket.timeout(5000).emitWithAck('gift:withdraw').catch(() => null);
    setText('');
    setEditing(true);
  };

  if (me.no && !editing) {
    return (
      <section className="card flex flex-col gap-3">
        <MyNumber no={me.no} />
        <p className="rounded-xl bg-slate-900 p-3 text-lg">💬 {me.hint}</p>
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
      <h2 className="font-bold">내가 준비한 선물의 힌트</h2>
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

function MyNumber({ no }) {
  return (
    <div className="rounded-xl bg-amber-400 p-4 text-center text-slate-900">
      <p className="text-sm font-bold">내 선물 번호</p>
      <p className="text-6xl font-black">{no}번</p>
      <p className="mt-1 text-sm font-bold">선물에 {no}번이라고 적어 붙여 주세요</p>
    </div>
  );
}

/** 고르기·끝 단계: 내 선물과 내가 고른 선물 */
function MyGift({ gift }) {
  const { me, gifts } = gift;
  const picked = gifts.find((g) => g.pickedByMe);
  return (
    <section className="card flex flex-col gap-2">
      {picked ? (
        <div className="rounded-xl bg-emerald-700 p-4 text-center">
          <p className="text-sm font-bold">🎉 내가 고른 선물</p>
          <p className="text-5xl font-black">{picked.no}번</p>
          <p className="mt-1">💬 {picked.hint}</p>
          {picked.owner && <p className="mt-1 text-sm">보낸 사람: {picked.owner}</p>}
          <p className="mt-2 text-sm font-bold text-emerald-100">앞에서 {picked.no}번 선물을 가져가세요</p>
        </div>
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

/** 고르기: 남은 선물 중 하나를 고른다 */
function PickArea({ gift }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!gift.me.canPick) return null;
  const choices = gift.gifts.filter((g) => !g.picker && !g.mine);

  const pick = async (g) => {
    if (!window.confirm(`${g.no}번 선물을 고를까요?\n💬 ${g.hint}`)) return;
    setBusy(true);
    const res = await socket.timeout(5000).emitWithAck('gift:pick', g.no).catch(() => null);
    setBusy(false);
    setError(res?.ok ? '' : (res?.error ?? '고르지 못했어요. 다시 눌러 주세요.'));
  };

  return (
    <section className="card flex flex-col gap-2 ring-2 ring-amber-400">
      <h2 className="font-bold">🎁 진행자가 부르면 선물을 골라 주세요</h2>
      {error && <p className="rounded-lg bg-rose-900/60 p-2 text-sm text-rose-100">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        {choices.map((g) => (
          <button key={g.no} disabled={busy} onClick={() => pick(g)} className="flex flex-col gap-1 rounded-xl bg-indigo-600 p-3 text-left active:scale-95">
            <span className="text-2xl font-black">{g.no}번</span>
            <span className="text-sm leading-snug">{g.hint}</span>
            {g.owner && <span className="text-xs text-indigo-200">보낸 사람: {g.owner}</span>}
          </button>
        ))}
      </div>
    </section>
  );
}

/** 전체 선물 목록 */
function GiftList({ gift }) {
  if (gift.listHidden) {
    return (
      <section className="card text-center">
        <p className="text-3xl">🤫</p>
        <p className="mt-1 font-bold">지금까지 선물 {gift.total}개가 등록됐어요</p>
        <p className="mt-1 text-sm text-slate-400">다른 분들의 힌트는 모두 등록한 뒤에 공개돼요.</p>
      </section>
    );
  }
  if (!gift.gifts.length) {
    return <p className="text-center text-sm text-slate-400">아직 등록된 선물이 없어요.</p>;
  }
  return (
    <section className="card flex flex-col gap-2">
      <h2 className="font-bold">
        선물 {gift.total}개 {gift.status !== 'collect' && <span className="text-sm font-normal text-slate-400">· 고른 선물 {gift.pickedCount}개</span>}
      </h2>
      <ul className="flex flex-col gap-1">
        {gift.gifts.map((g) => (
          <li key={g.no} className={`flex gap-3 rounded-lg px-3 py-2 ${g.picker ? 'bg-slate-900 text-slate-500' : 'bg-slate-700'}`}>
            <span className="w-10 shrink-0 font-black">{g.no}번</span>
            <span className="min-w-0 flex-1">
              {g.hint}
              {g.mine && <span className="text-amber-300"> (내 선물)</span>}
              {g.owner && !g.mine && <span className="block text-xs text-slate-400">보낸 사람: {g.owner}</span>}
            </span>
            {g.picker && <span className="shrink-0 text-sm text-emerald-400">→ {g.picker}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

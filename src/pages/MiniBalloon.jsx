// 풍선 버티기 폰 화면 (docs/specs/balloon.md): 참가하기 → 카운트다운 → 내 풍선 + 점수 + [멈추기] → 확보 점수 → 결과.
import { useEffect, useState } from 'react';
import { serverNow, socket, useStore } from '../lib/socket.js';
import { NameGate } from '../components/NameForm.jsx';
import RankList, { Center } from '../components/RankList.jsx';
import { BALLOON_MIN_R, BalloonRider, radiusOf } from '../components/Balloon.jsx';

export default function MiniBalloon() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">🎈 풍선 버티기</h1>
      <NameGate>
        <BalloonGame />
      </NameGate>
    </main>
  );
}

function BalloonGame() {
  const b = useStore('balloon');
  const name = useStore('name');
  const team = useStore('team');
  const face = useStore('avatar')?.me;
  const theme = useStore('avatar')?.theme;
  const [now, setNow] = useState(serverNow);
  // 누른 판과 그때 점수. 서버 응답 전에 바로 "확보"를 보여 주려고 기억한다.
  const [pressed, setPressed] = useState(null);
  const inflating = b?.status === 'inflating';

  useEffect(() => {
    if (!inflating) return;
    const t = setInterval(() => setNow(serverNow()), 100);
    return () => clearInterval(t);
  }, [inflating]);

  if (!b) return <p className="text-slate-400">서버에 연결하는 중…</p>;
  const me = b.me;
  const person = { ...face, name, team };
  const max = b.maxScore;

  if (b.status === 'idle') {
    return (
      <Center className="gap-4">
        <BalloonRider person={person} theme={theme} r={BALLOON_MIN_R + 8} pose="hold" size={110} />
        {me.joined ? (
          <>
            <p className="text-2xl font-black">참가 완료! 🎈</p>
            <p className="text-slate-400">진행자가 시작하면 풍선이 부풀어요 · 참가 {b.count}명</p>
            <button className="btn-ghost px-4 py-2 text-sm" onClick={() => socket.emit('balloon:leave')}>
              참가 취소
            </button>
          </>
        ) : (
          <>
            <p className="text-slate-300">풍선이 터지기 전에 멈추면, 그 점수만큼 하늘 높이 떠올라요!</p>
            <button className="btn-primary w-full py-5 text-2xl" disabled={!me.canPlay} onClick={() => socket.emit('balloon:join')}>
              🎈 참가하기
            </button>
            <p className="text-sm text-slate-400">참가 {b.count}명</p>
          </>
        )}
      </Center>
    );
  }

  if (b.status === 'popped') {
    return (
      <>
        <div className={`rounded-2xl p-6 text-center ${me.rank === 1 ? 'bg-emerald-600' : 'bg-slate-700'}`}>
          {!me.joined ? (
            <p className="text-xl font-bold">이번 판은 구경했어요</p>
          ) : me.stopped ? (
            <>
              <p className="text-3xl font-black">{me.rank === 1 ? '🏆 1등!' : `${me.rank}등`}</p>
              <p className="mt-1 text-lg">{me.score}점 높이까지 날아올랐어요!</p>
            </>
          ) : (
            <p className="text-3xl font-black">펑! 💥 0점</p>
          )}
        </div>
        <RankList
          rows={b.results.map((r) => ({
            rank: r.rank,
            label: r.name,
            face: r.face,
            value: r.popped ? '펑! 0점' : `${r.score}점`,
            highlight: r.rank === 1,
            dim: r.popped,
          }))}
        />
      </>
    );
  }

  // 부풀기 중
  if (!me.joined) {
    return (
      <Center>
        <p className="text-5xl">👀</p>
        <p className="mt-4 text-xl font-bold">이번 판은 구경해요</p>
        <p className="mt-2 text-slate-400">다음 판 참가 받기 때 [참가하기]를 눌러 주세요</p>
      </Center>
    );
  }
  const score = Math.floor((now - b.startAt) / 100);
  const mine = pressed?.round === b.round ? pressed : null;
  const myScore = me.stopped ? me.score : mine?.score;
  const r = (s) => radiusOf(s, max);

  if (myScore != null) {
    return (
      <Center className="gap-3 rounded-3xl bg-sky-900/60">
        <BalloonRider person={person} theme={theme} r={r(myScore)} pose="hang" sway size={150} />
        <p className="text-4xl font-black text-amber-300">🎈 {myScore}점 확보!</p>
        <p className="text-slate-300">하늘로 떠올랐어요. 땅에 남은 사람 {b.left}명</p>
      </Center>
    );
  }

  if (score < 0) {
    return (
      <Center>
        <p className="text-9xl font-black">{Math.ceil(-score / 10)}</p>
        <p className="mt-4 text-xl text-slate-300">곧 풍선이 부풀어요!</p>
      </Center>
    );
  }

  const stop = () => {
    const ms = serverNow() - b.startAt;
    setPressed({ round: b.round, score: Math.floor(ms / 100) });
    socket.emit('balloon:stop', ms);
  };

  // 화면 어디를 눌러도 멈춘다
  return (
    <section
      onPointerDown={stop}
      data-balloon-pad
      className="flex flex-1 touch-none flex-col items-center justify-center gap-3 rounded-3xl bg-rose-600 text-center select-none"
    >
      <p className="font-mono text-7xl font-black">{score}점</p>
      <BalloonRider person={person} theme={theme} r={r(score)} pose="hold" size={150} />
      <p className="text-4xl font-black">✋ 멈추기!</p>
      <p className="text-sm font-bold text-white/80">화면 아무 곳이나 터치 · 언제 터질지 몰라요</p>
    </section>
  );
}

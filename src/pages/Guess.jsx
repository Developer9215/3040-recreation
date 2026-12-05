import { useEffect, useState } from 'react';
import { serverNow, socket, useStore } from '../lib/socket.js';
import { NameGate } from '../components/NameForm.jsx';
import RankList, { Center } from '../components/RankList.jsx';

export default function Guess() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">🙈 양세찬 게임</h1>
      <NameGate>
        <Game />
      </NameGate>
    </main>
  );
}

function Game() {
  const game = useStore('guess');
  const connected = useStore('connected');
  const status = game?.status;

  // 대기 중이면 자동으로 참가 신청 (진행자가 초기화한 뒤에도 다시 신청)
  useEffect(() => {
    if (connected && status === 'idle' && game.joined === false) socket.emit('guess:join');
  }, [connected, status, game?.joined]);

  if (!game) return <p className="text-slate-400">서버에 연결하는 중…</p>;

  if (status === 'idle') {
    return (
      <Center>
        <p className="text-6xl">🙈</p>
        <p className="mt-4 text-xl font-bold">진행자의 시작을 기다려 주세요</p>
        <p className="mt-2 text-slate-400">참가 신청 {game.joinedCount}명</p>
        <div className="card mt-6 text-left text-sm text-slate-300">
          <p>① 다른 참가자 한 명이 내 제시어를 정해 줍니다. 나는 다른 누군가의 제시어를 정해 줍니다.</p>
          <p className="mt-2">② 내 화면에는 내 제시어만 가려지고, 다른 사람들의 제시어는 보입니다.</p>
          <p className="mt-2">③ 예/아니오 질문으로 추리해서, 알 것 같으면 폰에 답을 입력하세요.</p>
          <p className="mt-2 font-bold text-amber-200">🏅 맞히면 +{game.pointRule.solve}점, 내가 정해 준 제시어를 그 사람이 맞혀도 나에게 +{game.pointRule.write}점!</p>
        </div>
      </Center>
    );
  }

  // 이번 판에 참가하지 않은 사람(늦게 들어옴 등)은 구경만
  if (!game.me) {
    return (
      <>
        <p className="rounded-xl bg-slate-800 p-3 text-sm text-slate-300">
          이번 판에는 참가하지 않았어요. 다음 판에 참가하려면 이 화면을 열어 두세요.
        </p>
        {status !== 'writing' && <Board game={game} />}
      </>
    );
  }

  if (status === 'writing') return <Writing game={game} />;
  if (status === 'ended') return <Results game={game} />;
  return <Playing game={game} />;
}

/** 내가 맡은 사람의 제시어 정하기 */
function Writing({ game }) {
  return (
    <>
      {game.myWrites.length > 0 ? (
        game.myWrites.map((w) => <WriteCard key={`${game.round}-${w.no}`} target={w} writePoints={game.pointRule.write} />)
      ) : (
        <p className="card text-slate-300">이번 판에는 내가 정해 줄 제시어가 없어요.</p>
      )}
      <p className="text-center text-slate-400">
        내 제시어는 다른 사람이 정하는 중… ({game.written}/{game.total}명 완료)
      </p>
    </>
  );
}

function WriteCard({ target, writePoints }) {
  const [value, setValue] = useState(target.word);
  const [error, setError] = useState('');
  const saved = target.word && value.trim() === target.word;

  const submit = (e) => {
    e.preventDefault();
    setError('');
    socket.emit('guess:write', target.no, value, (res) => !res.ok && setError(res.error));
  };

  return (
    <form className="card flex flex-col gap-3" onSubmit={submit}>
      <h2 className="text-lg font-bold">
        🖊 <span className="text-amber-300">{target.name}</span>님의 제시어를 정해 주세요
      </h2>
      <p className="text-sm text-slate-400">
        {target.name}님에게만 보이지 않습니다. 사람·동물·물건·음식처럼 질문으로 맞힐 수 있는 것으로 정해 주세요.
      </p>
      <p className="rounded-lg bg-amber-900/40 p-2 text-sm text-amber-100">
        🏅 {target.name}님이 맞히면 <b>나도 +{writePoints}점</b>! 너무 어려운 제시어는 나에게도 손해예요.
      </p>
      <input
        className="input text-lg"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="예: 기린, 떡볶이, 모세"
        maxLength={20}
        enterKeyHint="done"
      />
      <button className="btn-primary" disabled={!value.trim() || saved}>
        {saved ? '✓ 저장됨 (시작 전까지 고칠 수 있어요)' : target.word ? '고쳐서 저장' : '저장'}
      </button>
      {error && <p className="text-sm text-rose-300">{error}</p>}
    </form>
  );
}

function useNow(active) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

function Playing({ game }) {
  const now = useNow(!!game.endAt);
  const left = game.endAt ? Math.max(0, game.endAt - now) : null;

  return (
    <>
      {left !== null && (
        <p className={`text-center font-mono text-3xl font-black ${left < 30000 ? 'text-rose-400' : ''}`}>
          ⏱ {Math.floor(left / 60000)}:{String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}
        </p>
      )}
      <MyCard key={game.round} game={game} />
      {game.teams && <TeamProgress teams={game.teams} rule={game.pointRule} />}
      <Board game={game} />
    </>
  );
}

/** 내 제시어(가려짐) + 답 입력 */
function MyCard({ game }) {
  const { me } = game;
  const [value, setValue] = useState('');
  const [feedback, setFeedback] = useState(null); // { correct, text }

  if (me.solved) {
    return (
      <section className="rounded-2xl bg-emerald-600 p-5 text-center">
        <p className="text-sm text-emerald-100">내 제시어</p>
        <p className="mt-1 text-4xl font-black break-all">{me.word}</p>
        <p className="mt-2 text-lg font-bold">🎉 맞혔어요! +{game.pointRule.solve}점</p>
        <MyPoints me={me} className="text-emerald-100" />
        <p className="mt-1 text-sm text-emerald-100">이제 다른 사람들의 질문에 답해 주세요.</p>
      </section>
    );
  }

  const submit = (e) => {
    e.preventDefault();
    const text = value.trim();
    if (!text) return;
    socket.emit('guess:answer', text, (res) => {
      if (!res.ok) return;
      setFeedback({ correct: res.correct, text });
      if (!res.correct) setValue('');
    });
  };

  return (
    <form className="rounded-2xl bg-indigo-700 p-5" onSubmit={submit}>
      <p className="text-center text-sm text-indigo-200">내 제시어 {me.writer && `(${me.writer}님이 정함)`}</p>
      <p className="my-2 text-center text-5xl">❓❓❓</p>
      <div className="flex gap-2">
        <input
          className="input min-w-0 flex-1 text-lg"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="알 것 같으면 입력"
          maxLength={20}
          enterKeyHint="send"
          autoComplete="off"
        />
        <button className="btn bg-amber-400 px-4 text-slate-900" disabled={!value.trim()}>
          정답!
        </button>
      </div>
      {feedback && !feedback.correct && (
        <p className="mt-2 text-center font-bold text-rose-200">
          땡! "{feedback.text}"은(는) 아니에요. ({me.attempts}번 시도)
        </p>
      )}
      <MyPoints me={me} className="text-indigo-200" />
    </form>
  );
}

/** 내 점수와 출제 점수 현황 */
function MyPoints({ me, className = '' }) {
  return (
    <p className={`mt-2 text-center text-sm ${className}`}>
      내 점수 <b>{me.points}점</b>
      {me.writeTotal > 0 && ` · 내가 정해 준 제시어 ${me.writeSolved}/${me.writeTotal}명 맞힘`}
    </p>
  );
}

function TeamProgress({ teams, rule }) {
  return (
    <section className="card flex flex-col gap-1">
      <h2 className="text-sm font-bold text-slate-300">팀 점수 (맞힌 사람 +{rule.solve}, 출제자 +{rule.write})</h2>
      {teams.map((t) => (
        <div key={t.name} className="flex items-center gap-3">
          <span className="w-6 shrink-0 text-center text-sm text-slate-400">{t.rank}</span>
          <span className="min-w-0 flex-1 truncate font-bold">{t.name}</span>
          <span className="text-xs text-slate-400">
            맞힘 {t.solved}/{t.members}
          </span>
          <span className="w-12 text-right font-mono font-bold">{t.points}점</span>
        </div>
      ))}
    </section>
  );
}

/** 참가자 제시어판. 내 칸은 맞히기 전까지 가려진다. */
function Board({ game }) {
  return (
    <section className="grid grid-cols-2 gap-2">
      {game.players.map((p) => (
        <div
          key={p.no}
          className={`rounded-xl p-3 text-center ${
            p.mine ? 'bg-indigo-900 ring-2 ring-indigo-400' : p.solved ? 'bg-emerald-800' : 'bg-slate-800'
          }`}
        >
          <p className="truncate text-sm text-slate-300">
            {p.name}
            {p.mine && ' (나)'}
            {p.team && <span className="text-slate-400"> · {p.team}</span>}
          </p>
          <p className="mt-1 text-2xl font-black break-all">{p.word ?? '❓'}</p>
          <p className="mt-1 h-5 text-xs font-bold text-emerald-300">
            {p.solved && '✓ 맞힘'}
          </p>
        </div>
      ))}
    </section>
  );
}

function Results({ game }) {
  const { me } = game;
  const myTeam = game.teams?.find((t) => game.players.some((p) => p.mine && (p.team || p.name) === t.name));
  const winner = game.mode === 'team' ? myTeam?.rank === 1 : me.rank === 1;

  return (
    <>
      <section className={`rounded-2xl p-5 text-center ${winner ? 'bg-emerald-600' : 'bg-slate-700'}`}>
        <p className="text-sm text-slate-200">내 제시어는</p>
        <p className="mt-1 text-4xl font-black break-all">{me.word}</p>
        <p className="mt-2 text-lg font-bold">
          {game.mode === 'team'
            ? myTeam && `${myTeam.name} ${myTeam.rank === 1 ? '🏆 승리!' : `${myTeam.rank}등`}`
            : me.rank
              ? me.rank === 1
                ? '🏆 1등!'
                : `${me.rank}등`
              : '아쉽게도 점수를 얻지 못했어요'}
        </p>
        <MyPoints me={me} className="text-slate-200" />
      </section>
      {game.mode === 'team' ? (
        <RankList
          rows={game.teams.map((t) => ({
            rank: t.rank,
            label: t.isTeam ? `${t.name} (${t.members}명)` : t.name,
            value: `${t.points}점 · 맞힘 ${t.solved}/${t.members}`,
            highlight: t.rank === 1,
          }))}
        />
      ) : (
        <RankList
          rows={[...game.players]
            .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || b.points - a.points)
            .map((p) => ({ rank: p.rank, label: p.name, value: `${p.points}점${p.solved ? ' · 맞힘' : ''}`, highlight: p.rank === 1, dim: !p.points }))}
        />
      )}
      <Board game={game} />
    </>
  );
}

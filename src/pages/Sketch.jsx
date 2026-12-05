import { useEffect, useState } from 'react';
import { serverNow, socket, useStore } from '../lib/socket.js';
import { NameGate } from '../components/NameForm.jsx';
import RankList, { Center } from '../components/RankList.jsx';
import SketchCanvas, { COLORS, ERASER } from '../components/SketchCanvas.jsx';

export default function Sketch() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3 p-4">
      <h1 className="text-xl font-bold">🎨 그림 맞히기</h1>
      <NameGate>
        <Game />
      </NameGate>
    </main>
  );
}

/** 결과 내역 한 줄: 출제 점수(개수) · 정답 점수(개수). 팀전은 정답만 */
export function sketchScoreText(s, team) {
  if (team) return `🎯 정답 ${s.solvePoints}점 (${s.solved}개)`;
  return `✏️ 출제 ${s.drawPoints}점 (${s.drawn}개) · 🎯 정답 ${s.solvePoints}점 (${s.solved}개)`;
}

export function useNow(active, interval = 250) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(serverNow()), interval);
    return () => clearInterval(timer);
  }, [active, interval]);
  return now;
}

function Game() {
  const game = useStore('sketch');
  const connected = useStore('connected');
  const status = game?.status;

  // 대기 중이면 자동으로 참가 신청
  useEffect(() => {
    if (connected && status === 'idle' && game.joined === false) socket.emit('sketch:join');
  }, [connected, status, game?.joined]);

  if (!game) return <p className="text-slate-400">서버에 연결하는 중…</p>;

  if (status === 'idle') {
    return (
      <Center>
        <p className="text-6xl">🎨</p>
        <p className="mt-4 text-xl font-bold">진행자의 시작을 기다려 주세요</p>
        <p className="mt-2 text-slate-400">참가 신청 {game.joinedCount}명</p>
        <div className="card mt-6 text-left text-sm text-slate-300">
          <p>① 차례가 되면 내 폰에 제시어가 나와요. 폰에 그림으로 그려 주세요. (글자·숫자는 쓰면 안 돼요!)</p>
          <p className="mt-2">② 그림은 앞 화면과 모두의 폰에 실시간으로 그려집니다.</p>
          <p className="mt-2">③ 나머지는 정답을 폰에 입력하세요. 가장 먼저 맞힌 사람이 점수를 받습니다.</p>
        </div>
      </Center>
    );
  }

  if (status === 'ended') return <Results game={game} />;
  if (status === 'choosing') return <Choosing game={game} />;
  return <Turn game={game} />;
}

function TurnHeader({ game }) {
  const { turn } = game;
  return (
    <p className="text-center text-sm text-slate-400">
      {turn.no} / {game.totalTurns}번째 · 그리는 사람 <span className="font-bold text-slate-100">{turn.drawer}</span>
      {turn.drawerTeam && ` (${turn.drawerTeam})`}
    </p>
  );
}

/** 그릴 사람: 제시어 고르기 / 나머지: 기다리기 */
function Choosing({ game }) {
  const { turn, me } = game;
  const [custom, setCustom] = useState('');
  const [error, setError] = useState('');

  if (!me?.drawer) {
    return (
      <>
        <TurnHeader game={game} />
        <Center>
          <p className="text-5xl">🤔</p>
          <p className="mt-4 text-xl font-bold">{turn.drawer}님이 그릴 제시어를 고르는 중…</p>
          {game.mode === 'team' && (
            <p className="mt-2 text-slate-400">
              {me?.team && me.team === turn.drawerTeam ? '우리 팀 차례! 그림을 보고 맞혀 주세요.' : `${turn.drawerTeam} 팀원만 맞힐 수 있어요.`}
            </p>
          )}
        </Center>
      </>
    );
  }

  const choose = (word) => {
    setError('');
    socket.emit('sketch:choose', word, (res) => !res.ok && setError(res.error));
  };

  return (
    <>
      <TurnHeader game={game} />
      <section className="rounded-2xl bg-indigo-700 p-5 text-center">
        <p className="text-2xl font-black">✏️ 내 차례예요!</p>
        <p className="mt-1 text-sm text-indigo-100">그릴 제시어를 하나 고르세요. 고르면 바로 시간이 시작됩니다.</p>
      </section>
      {turn.choices?.map((w) => (
        <button key={w} className="btn bg-amber-400 py-5 text-2xl text-slate-900" onClick={() => choose(w)}>
          {w}
        </button>
      ))}
      <form
        className="card flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (custom.trim()) choose(custom);
        }}
      >
        <input
          className="input min-w-0 flex-1"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          placeholder="직접 정하기"
          maxLength={20}
          autoComplete="off"
        />
        <button className="btn-primary shrink-0" disabled={!custom.trim()}>
          이걸로
        </button>
      </form>
      {error && <p className="text-sm text-rose-300">{error}</p>}
    </>
  );
}

function Timer({ turn, active }) {
  const now = useNow(active);
  if (!turn.endAt) return null;
  const left = Math.max(0, turn.endAt - now);
  return <span className={`font-mono text-2xl font-black ${left < 10000 ? 'text-rose-400' : ''}`}>⏱ {Math.ceil(left / 1000)}초</span>;
}

/** 그리는 중 / 정답 공개 */
function Turn({ game }) {
  const { turn, me } = game;
  const drawing = game.status === 'drawing';
  const amDrawer = drawing && me?.drawer;

  return (
    <>
      <TurnHeader game={game} />
      <section className="flex items-center justify-between gap-3">
        {amDrawer ? (
          <span className="min-w-0 truncate text-xl">
            제시어 <span className="font-black text-amber-300">{turn.word}</span>
          </span>
        ) : drawing ? (
          <span className={`min-w-0 truncate font-mono font-black text-amber-300 ${turn.hint ? 'text-xl tracking-widest' : 'text-base text-slate-400'}`}>
            {turn.hint ?? '힌트는 잠시 후에'}
          </span>
        ) : (
          <span className="min-w-0 truncate text-xl">
            정답 <span className="font-black text-amber-300">{turn.word}</span>
          </span>
        )}
        {drawing && <Timer turn={turn} active={drawing} />}
      </section>

      {amDrawer ? <DrawerPad game={game} /> : <SketchCanvas turn={turn.no} />}

      {drawing && !me?.drawer && <GuessInput key={turn.no} game={game} />}
      {!drawing && <RevealCard game={game} />}
      <Feed feed={game.feed} />
    </>
  );
}

function DrawerPad({ game }) {
  const [color, setColor] = useState(0);
  const [width, setWidth] = useState(1);
  return (
    <>
      <SketchCanvas turn={game.turn.no} editable color={color} width={width} />
      <div className="flex items-center gap-2">
        {COLORS.map((c, i) => (
          <button
            key={c}
            aria-label={i === ERASER ? '지우개' : `색 ${i + 1}`}
            onClick={() => setColor(i)}
            className={`flex h-9 flex-1 items-center justify-center rounded-lg border-2 border-slate-500 text-lg ${color === i ? 'ring-4 ring-sky-400' : ''}`}
            style={{ background: i === ERASER ? '#334155' : c }}
          >
            {i === ERASER && '🧽'}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        {[0, 1, 2].map((w) => (
          <button
            key={w}
            onClick={() => setWidth(w)}
            className={`flex h-10 flex-1 items-center justify-center rounded-lg bg-slate-800 ${width === w ? 'ring-2 ring-sky-400' : ''}`}
            aria-label={`굵기 ${w + 1}`}
          >
            <span className="rounded-full bg-slate-100" style={{ width: [6, 12, 22][w], height: [6, 12, 22][w] }} />
          </button>
        ))}
        <button className="btn-ghost h-10 flex-1 px-1 py-0 text-sm whitespace-nowrap" onClick={() => socket.emit('sketch:undo')}>
          ↶ 되돌리기
        </button>
        <button
          className="btn-ghost h-10 flex-1 px-1 py-0 text-sm whitespace-nowrap"
          onClick={() => window.confirm('그림을 모두 지울까요?') && socket.emit('sketch:clear')}
        >
          🗑 전체
        </button>
      </div>
      <p className="text-center text-xs text-slate-400">글자·숫자를 쓰거나 말·몸짓으로 알려 주면 안 돼요!</p>
    </>
  );
}

function GuessInput({ game }) {
  const { me, turn } = game;
  const [value, setValue] = useState('');
  const [wrong, setWrong] = useState('');

  if (!me) return <p className="text-center text-sm text-slate-400">이번 판에는 참가하지 않았어요. 구경하며 함께 맞혀 보세요!</p>;
  if (!me.canGuess) {
    return <p className="rounded-xl bg-slate-800 p-3 text-center text-slate-300">{turn.drawerTeam} 차례예요. 그 팀원만 맞힐 수 있어요.</p>;
  }

  const submit = (e) => {
    e.preventDefault();
    const text = value.trim();
    if (!text) return;
    socket.emit('sketch:answer', text, (res) => {
      if (!res?.ok) return;
      setValue('');
      setWrong(res.correct ? '' : text);
    });
  };

  return (
    <form className="flex flex-col gap-1" onSubmit={submit}>
      <div className="flex gap-2">
        <input
          className="input min-w-0 flex-1"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="정답 입력"
          maxLength={20}
          enterKeyHint="send"
          autoComplete="off"
        />
        <button className="btn shrink-0 bg-amber-400 px-4 text-slate-900" disabled={!value.trim()}>
          정답!
        </button>
      </div>
      {wrong && <p className="text-center text-sm font-bold text-rose-300">땡! "{wrong}"은(는) 아니에요.</p>}
    </form>
  );
}

function RevealCard({ game }) {
  const { turn, me } = game;
  const mine = turn.solver && game.feed.some((f) => f.correct && f.mine);
  return (
    <section className={`rounded-2xl p-4 text-center ${turn.solver ? 'bg-emerald-600' : 'bg-slate-700'}`}>
      {turn.solver ? (
        <p className="text-xl font-black">
          {mine ? '🎉 내가 맞혔어요!' : `🎉 ${turn.solver}님 정답!`}
          {turn.solvedBy === 'admin' && <span className="text-sm font-normal"> (진행자 인정)</span>}
        </p>
      ) : (
        <p className="text-xl font-black">{turn.endedBy === 'timeout' ? '⏰ 시간 종료' : '⏭ 이번 차례 종료'}</p>
      )}
      <p className="mt-1 text-sm text-slate-100">진행자가 다음 차례를 시작할 때까지 기다려 주세요.{me && ` · 내 점수 ${me.points}점`}</p>
    </section>
  );
}

/** 지금까지 나온 답 (틀린 답은 내용 표시, 정답은 이름만) */
export function Feed({ feed, limit = 6 }) {
  if (!feed.length) return null;
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {feed
        .slice(-limit)
        .reverse()
        .map((f, i) => (
          <li key={i} className={`truncate rounded-lg px-3 py-1 ${f.correct ? 'bg-emerald-800 font-bold' : 'bg-slate-800 text-slate-300'}`}>
            {f.correct ? `🎉 ${f.name}님 정답!` : `${f.name}: ${f.text}`}
          </li>
        ))}
    </ul>
  );
}

function Results({ game }) {
  const team = game.mode === 'team';
  const mine = game.standings.find((s) => s.mine);
  return (
    <>
      <section className={`rounded-2xl p-5 text-center ${mine?.rank === 1 ? 'bg-emerald-600' : 'bg-slate-700'}`}>
        <p className="text-sm text-slate-200">🏁 그림 맞히기 끝!</p>
        <p className="mt-1 text-3xl font-black">
          {mine ? (mine.rank === 1 ? '🏆 1등!' : `${mine.rank}등`) : '수고하셨어요'}
        </p>
        {mine && (
          <>
            <p className="mt-1 text-slate-100">
              {team ? `${mine.name} ` : '내 점수 '}
              {mine.points}점
            </p>
            {!team && (
              <p className="mt-2 flex justify-center gap-2 text-sm">
                <span className="rounded-lg bg-black/25 px-2 py-1">✏️ 출제 {mine.drawPoints}점 ({mine.drawn}개)</span>
                <span className="rounded-lg bg-black/25 px-2 py-1">🎯 정답 {mine.solvePoints}점 ({mine.solved}개)</span>
              </p>
            )}
          </>
        )}
      </section>
      <RankList
        rows={game.standings.map((s) => ({
          rank: s.rank,
          label: team && s.isTeam ? `${s.name} (${s.members}명)` : s.name,
          sub: sketchScoreText(s, team),
          value: `${s.points}점`,
          highlight: s.rank === 1,
        }))}
      />
      {/* 제시어를 고르던 중에 끝났으면 마지막 그림이 없다 */}
      {game.turn?.word && (
        <>
          <p className="text-center text-sm text-slate-400">마지막 그림 · 정답 {game.turn.word}</p>
          <SketchCanvas turn={game.turn.no} />
        </>
      )}
    </>
  );
}

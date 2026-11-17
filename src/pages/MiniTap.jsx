import { useEffect, useRef, useState } from 'react';
import { serverNow, socket, useStore } from '../lib/socket.js';
import { useWakeLock } from '../lib/audio.js';
import { NameGate } from '../components/NameForm.jsx';
import RankList, { Center } from '../components/RankList.jsx';

export default function MiniTap() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">👆 터치 대결</h1>
      <NameGate>
        <TapGame />
      </NameGate>
    </main>
  );
}

function TapGame() {
  const tap = useStore('tap');
  const connected = useStore('connected');
  const [count, setCount] = useState(0);
  const [now, setNow] = useState(serverNow);
  const countRef = useRef(0); // 내 기기에서 센 횟수
  const sentRef = useRef(0); // 서버에 보고한 횟수

  const { status, round, startAt, endAt, joined } = tap ?? {};
  const running = status === 'running';

  useWakeLock(true);

  // 참가 등록 (진행자가 초기화한 뒤에도 자동으로 다시 등록)
  useEffect(() => {
    if (connected && joined === false) socket.emit('tap:join');
  }, [connected, joined]);

  // 라운드가 바뀌면 서버 값으로 맞춘다. 새 라운드는 0, 도중에 새로고침했다면 보고했던 횟수부터 이어진다.
  useEffect(() => {
    if (round === undefined) return;
    countRef.current = sentRef.current = tap.myCount;
    setCount(tap.myCount);
  }, [round]);

  // 진행 중: 남은 시간 갱신 + 누적 횟수 보고
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      setNow(serverNow());
      if (countRef.current > sentRef.current) {
        sentRef.current = countRef.current;
        socket.emit('tap:count', countRef.current);
      }
    }, 100);
    return () => clearInterval(timer);
  }, [running]);

  if (!tap) return <p className="text-slate-400">서버에 연결하는 중…</p>;

  const teamMode = tap.mode === 'team';
  const myTeam = teamMode && tap.myEntry?.isTeam ? tap.myEntry : null;
  const unit = teamMode ? '평균 ' : '';

  if (status === 'idle') {
    return (
      <Center>
        <p className="text-5xl">⏳</p>
        <p className="mt-4 text-xl font-bold">진행자의 시작 신호를 기다려 주세요</p>
        <p className="mt-2 text-slate-400">현재 참가자 {tap.players}명</p>
      </Center>
    );
  }

  if (status === 'ended') {
    return (
      <>
        <div className={`rounded-2xl p-6 text-center ${tap.myRank === 1 ? 'bg-emerald-600' : 'bg-slate-700'}`}>
          {tap.myRank ? (
            <>
              <p className="text-3xl font-black">
                {myTeam && `${myTeam.name} `}
                {tap.myRank === 1 ? '🏆 1등!' : `${tap.myRank}등`}
              </p>
              <p className="mt-1 text-lg">
                내 기록 {tap.myCount}번{myTeam && ` · 팀 평균 ${myTeam.value}번`}
              </p>
            </>
          ) : (
            <p className="text-lg font-bold">이번 라운드 결과</p>
          )}
        </div>
        <RankList
          rows={tap.ranking.map((e) => ({
            rank: e.rank,
            label: e.isTeam ? `${e.name} (${e.members}명)` : e.name,
            value: `${unit}${e.value}`,
            highlight: e.rank === 1,
          }))}
        />
      </>
    );
  }

  // 진행 중 (카운트다운 → 터치 → 집계)
  const countdown = now < startAt;
  const playing = !countdown && now < endAt;

  const onTap = () => {
    const t = serverNow();
    if (t < startAt || t >= endAt) return;
    countRef.current += 1;
    setCount(countRef.current);
  };

  return (
    <section
      onPointerDown={onTap}
      className={`flex flex-1 touch-none flex-col items-center justify-center rounded-3xl text-center select-none ${
        playing ? 'bg-rose-500 active:bg-rose-600' : 'bg-slate-800'
      }`}
    >
      {countdown ? (
        <>
          <p className="text-slate-300">{teamMode ? '팀전 — 팀원 평균으로 겨룹니다' : '개인전'}</p>
          <p className="text-9xl font-black">{Math.ceil((startAt - now) / 1000)}</p>
        </>
      ) : playing ? (
        <>
          <p className="font-mono text-2xl">{((endAt - now) / 1000).toFixed(1)}초</p>
          <p className="text-9xl font-black">{count}</p>
          <p className="text-xl font-bold">화면을 마구 터치하세요!</p>
          {tap.myRank && (
            <p className="mt-4 rounded-full bg-black/25 px-4 py-1 text-lg font-bold">
              {myTeam ? `${myTeam.name} ` : ''}현재 {tap.myRank}등
            </p>
          )}
        </>
      ) : (
        <>
          <p className="text-6xl font-black">{count}</p>
          <p className="mt-2 text-slate-300">집계 중…</p>
        </>
      )}
    </section>
  );
}

import { useEffect, useRef, useState } from 'react';
import { serverNow, socket, useStore } from '../lib/socket.js';
import { unlockAudio, useWakeLock } from '../lib/audio.js';
import { NameGate } from '../components/NameForm.jsx';

export default function Detective() {
  const detective = useStore('detective');

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">🕵️ 명탐정 게임: 진짜? 가짜!</h1>
      <NameGate>
        {!detective ? <p className="text-slate-400">서버에 연결하는 중…</p> : <Game game={detective} />}
      </NameGate>
    </main>
  );
}

function Game({ game }) {
  const [error, setError] = useState('');
  const { mySeat, reveal } = game;

  const pickSeat = (seat) => {
    setError('');
    socket.emit('detective:seat', seat, (res) => {
      if (!res.ok) setError(res.error);
    });
  };

  return (
    <>
      {error && <p className="rounded-xl bg-rose-900/60 p-3 text-sm text-rose-100">{error}</p>}
      {reveal && <Reveal reveal={reveal} mode={game.mode} mySeat={mySeat} />}

      {!mySeat ? (
        <SeatPicker seats={game.seats} onPick={pickSeat} />
      ) : (
        <section className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
          <p className="text-6xl font-black">{mySeat}번</p>
          {game.mode === 'music' ? <MusicSeat game={game} onError={setError} /> : <WordSeat game={game} />}
          <button
            className="text-sm text-slate-400 underline disabled:opacity-40"
            disabled={game.status === 'live'}
            onClick={() => pickSeat(null)}
          >
            자리 번호 다시 선택
          </button>
        </section>
      )}
    </>
  );
}

function SeatPicker({ seats, onPick }) {
  const many = seats.length > 4;
  return (
    <section className="card flex flex-col gap-3">
      <h2 className="font-bold">진행자가 배정한 자리 번호를 선택하세요</h2>
      <div className={`grid gap-3 ${many ? 'grid-cols-4' : 'grid-cols-2'}`}>
        {seats.map((s) => {
          const busy = s.taken && s.connected;
          return (
            <button
              key={s.seat}
              className={`btn-primary ${many ? 'px-0 py-5 text-2xl' : 'py-8 text-3xl'}`}
              disabled={busy}
              onClick={() => onPick(s.seat)}
            >
              {s.seat}번
              {busy && <span className="block text-xs font-normal">사용 중</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** 음악 모드: 오디오 연결 → 배정된 곡 미리 받기 → 서버가 정한 시각에 동시 재생 */
function MusicSeat({ game, onError }) {
  const connected = useStore('connected');
  const { status, startAt, offset, playing, myTrack, mySeat } = game;
  const live = status === 'live';
  const [unlocked, setUnlocked] = useState(false);
  const [loadedTrack, setLoadedTrack] = useState(null); // 다 받아 둔 음원 주소
  const audio = useRef(null);
  if (!audio.current) audio.current = new Audio();

  useWakeLock(unlocked);

  // 배정된 곡을 통째로 받아 둔다. 재생 순간에 받기 시작하면 기기마다 시작이 어긋난다.
  useEffect(() => {
    if (!unlocked || !myTrack) return;
    let cancelled = false;
    let objectUrl = null;
    fetch(myTrack)
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        audio.current.src = objectUrl;
        audio.current.load();
        setLoadedTrack(myTrack);
      })
      .catch(() => !cancelled && onError('음원 파일을 불러오지 못했습니다. 진행자에게 알려 주세요.'));
    return () => {
      cancelled = true;
      setLoadedTrack(null);
      audio.current.pause();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [unlocked, myTrack, onError]);

  // 준비 상태를 서버에 알림 (재접속하거나 자리를 다시 골랐을 때도 다시 알림)
  useEffect(() => {
    if (!connected || !unlocked || !mySeat) return;
    socket.emit('detective:ready');
    if (loadedTrack) socket.emit('detective:loaded', loadedTrack);
  }, [connected, unlocked, mySeat, loadedTrack]);

  // 서버가 정한 시각(startAt)에 곡의 offset 위치부터 재생. 늦게 받았으면 경과한 만큼 더 나아가 재생한다.
  // 진행자가 일시정지하면(playing=false) 멈춘다.
  const loaded = !!myTrack && loadedTrack === myTrack;
  useEffect(() => {
    const el = audio.current;
    if (!live || !loaded || !playing || !startAt) {
      el.pause();
      return;
    }
    const timer = setTimeout(
      () => {
        const elapsed = (offset ?? 0) + Math.max(0, serverNow() - startAt) / 1000;
        if (el.duration && elapsed >= el.duration) return;
        el.currentTime = elapsed;
        el.play().catch(() => {
          setUnlocked(false);
          onError('재생에 실패했습니다. 아래 버튼을 다시 눌러 주세요.');
        });
      },
      Math.max(0, startAt - serverNow()),
    );
    return () => {
      clearTimeout(timer);
      el.pause();
    };
  }, [live, loaded, playing, startAt, offset, onError]);

  const unlock = async () => {
    onError('');
    try {
      await unlockAudio(audio.current);
      setUnlocked(true);
    } catch {
      onError('오디오 연결에 실패했습니다. 다시 눌러 주세요.');
    }
  };

  if (!unlocked) {
    return (
      <>
        <p className="text-slate-300">이어폰을 착용한 뒤 아래 버튼을 눌러 주세요.</p>
        <button className="btn-primary w-full py-6 text-xl" onClick={unlock}>
          🎧 오디오 연결 및 준비 완료
        </button>
      </>
    );
  }
  if (live && loaded && playing) {
    return (
      <Panel color="bg-indigo-600" icon="🎵" title="재생 중" sub="들리는 음악에 맞춰 춤을 춰 주세요!" subColor="text-indigo-100" />
    );
  }
  if (live && loaded) {
    return <Panel color="bg-slate-700" icon="⏸" title="잠시 멈춤" sub="진행자가 다시 틀어 줄 때까지 기다려 주세요." subColor="text-slate-300" />;
  }
  if (status === 'revealed') {
    return <Panel color="bg-slate-700" icon="🔍" title="정답 공개" sub="다음 라운드를 기다려 주세요." subColor="text-slate-300" />;
  }
  if (!myTrack) {
    return (
      <Panel color="bg-slate-700" icon="🎼" title="곡 고르는 중" sub="진행자가 곡을 고르면 자동으로 받아 둡니다." subColor="text-slate-300" />
    );
  }
  if (!loaded) {
    return <Panel color="bg-amber-600" icon="⏬" title="음원 받는 중…" sub="잠시만 기다려 주세요." subColor="text-amber-100" />;
  }
  return (
    <Panel
      color="bg-emerald-700"
      icon="✅"
      title="준비 완료"
      sub="화면을 켜 둔 채로 음악이 나올 때까지 기다려 주세요."
      subColor="text-emerald-100"
    />
  );
}

/** 단어 모드: 시작하면 내 단어를 꾹 누르고 있을 때만 보여 준다(옆 사람이 엿보지 못하게). */
function WordSeat({ game }) {
  const [peek, setPeek] = useState(false);
  const { status, myWord } = game;

  if (status === 'idle' || !myWord) {
    return (
      <Panel
        color="bg-slate-700"
        icon="⏳"
        title="단어를 기다리는 중"
        sub="진행자가 시작하면 내 단어가 도착합니다."
        subColor="text-slate-300"
      />
    );
  }
  if (status === 'revealed') {
    return (
      <div className="w-full rounded-2xl bg-slate-700 p-8">
        <p className="text-sm text-slate-300">내가 받은 단어</p>
        <p className="mt-2 text-4xl font-black break-all">{myWord}</p>
      </div>
    );
  }
  const hide = () => setPeek(false);
  return (
    <>
      <button
        className="w-full rounded-2xl bg-indigo-600 p-8 select-none"
        style={{ WebkitTouchCallout: 'none' }}
        onPointerDown={() => setPeek(true)}
        onPointerUp={hide}
        onPointerLeave={hide}
        onPointerCancel={hide}
        onContextMenu={(e) => e.preventDefault()}
      >
        {peek ? (
          <>
            <p className="text-sm text-indigo-100">내 단어</p>
            <p className="mt-2 text-4xl font-black break-all">{myWord}</p>
          </>
        ) : (
          <>
            <p className="text-5xl">🤫</p>
            <p className="mt-3 text-xl font-bold">꾹 누르고 있으면 단어가 보여요</p>
          </>
        )}
      </button>
      <p className="text-sm text-slate-400">내 단어가 진짜인지 가짜인지는 알려 주지 않습니다.</p>
    </>
  );
}

function Reveal({ reveal, mode, mySeat }) {
  const iAmFake = reveal.fakes.some((f) => f.seat === mySeat);
  const unit = mode === 'music' ? '곡' : '단어';
  return (
    <section className="rounded-2xl bg-rose-700 p-5 text-center">
      <p className="text-sm font-bold text-rose-100">🔍 정답 공개</p>
      <p className="mt-2 text-2xl font-black">
        가짜는{' '}
        {reveal.fakes.map((f, i) => (
          <span key={f.seat}>
            {i > 0 && ', '}
            {f.seat}번{f.name && ` ${f.name}`}
          </span>
        ))}
      </p>
      <p className="mt-3 text-rose-100">
        진짜 {unit}: <b className="text-white">{reveal.real}</b> · 가짜 {unit}: <b className="text-white">{reveal.fake}</b>
      </p>
      {mySeat && <p className="mt-3 font-bold">{iAmFake ? '😈 내가 가짜였습니다!' : '😇 나는 진짜였습니다.'}</p>}
    </section>
  );
}

function Panel({ color, icon, title, sub, subColor }) {
  return (
    <div className={`w-full rounded-2xl p-8 ${color}`}>
      <p className="text-5xl">{icon}</p>
      <p className="mt-3 text-2xl font-bold">{title}</p>
      <p className={`mt-1 ${subColor}`}>{sub}</p>
    </div>
  );
}

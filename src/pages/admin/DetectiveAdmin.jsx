import { useEffect, useState } from 'react';
import { socket, useStore } from '../../lib/socket.js';

const MODES = [
  { id: 'music', label: '🎵 음악 모드' },
  { id: 'word', label: '🔤 단어 모드' },
];
const STATUS = {
  idle: '준비 중',
  live: { music: '🎵 재생 중', word: '🔤 단어 공개 중' },
  revealed: '🔍 정답 공개됨',
};

const config = (patch) => socket.emit('detective:config', patch);

export default function DetectiveAdmin() {
  const game = useStore('detective');
  const [error, setError] = useState('');
  if (!game?.tracks) return null; // 진행자용 정보가 도착하기 전

  const idle = game.status === 'idle';
  const live = game.status === 'live';
  const roundMode = game.round?.mode ?? game.mode;

  const start = () => {
    setError('');
    socket.emit('detective:start', (res) => !res.ok && setError(res.error));
  };

  return (
    <>
      <section className="card flex flex-col gap-3">
        <h2 className="font-bold">형식</h2>
        <div className="grid grid-cols-2 gap-2">
          {MODES.map((m) => (
            <button
              key={m.id}
              disabled={!idle}
              className={`btn ${game.mode === m.id ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'}`}
              onClick={() => config({ mode: m.id })}
            >
              {m.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-400">
          {game.mode === 'music'
            ? '가짜 자리에만 다른 곡이 재생됩니다. 참가자는 이어폰을 끼고 음악에 맞춰 춤을 춥니다.'
            : '가짜 자리에만 다른 단어가 전달됩니다. 참가자는 자기 단어를 설명하며 가짜를 찾습니다.'}
        </p>
      </section>

      <section className="card flex flex-col gap-3">
        <h2 className="font-bold">인원</h2>
        <Stepper
          label="참가 인원"
          value={game.seatCount}
          min={3}
          max={16}
          disabled={!idle}
          onChange={(v) => config({ seatCount: v })}
        />
        <Stepper
          label="가짜 인원"
          value={game.fakeCount}
          min={1}
          max={game.seatCount - 1}
          disabled={!idle}
          onChange={(v) => config({ fakeCount: v })}
        />
        <p className="text-center text-sm text-slate-300">
          진짜 <b className="text-emerald-300">{game.seatCount - game.fakeCount}명</b> / 가짜{' '}
          <b className="text-rose-300">{game.fakeCount}명</b>
        </p>
      </section>

      <section className="card flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-bold">
            가짜 자리{' '}
            <span className="text-sm font-normal text-slate-400">
              ({game.fakeSeats.length}/{game.fakeCount} 선택)
            </span>
          </h2>
          <button
            className="rounded-lg bg-slate-700 px-3 py-1 text-sm font-bold disabled:opacity-40"
            disabled={!idle}
            onClick={() => socket.emit('detective:randomFakes')}
          >
            🎲 랜덤
          </button>
        </div>
        <div className={`grid gap-2 ${game.seatCount > 4 ? 'grid-cols-4 sm:grid-cols-8' : 'grid-cols-4'}`}>
          {game.seats.map(({ seat }) => (
            <button
              key={seat}
              disabled={!idle}
              className={`btn px-0 text-lg ${game.fakeSeats.includes(seat) ? 'bg-rose-500' : 'bg-slate-700'}`}
              onClick={() => socket.emit('detective:toggleFake', seat)}
            >
              {seat}번
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-400">참가자 화면에는 진짜/가짜 여부가 표시되지 않습니다.</p>
      </section>

      {game.mode === 'music' ? <MusicSettings game={game} disabled={!idle} /> : <WordSettings game={game} disabled={!idle} />}

      <Seats game={game} mode={roundMode} />

      {error && <p className="rounded-xl bg-rose-900/60 p-3 text-sm text-rose-100">{error}</p>}
      <section className="grid grid-cols-3 gap-3">
        <button className="btn bg-emerald-600 py-6" disabled={game.status === 'revealed'} onClick={start}>
          {live && roundMode === 'music' ? '▶ 새로 시작' : game.mode === 'music' ? '▶ 전체 동시 재생' : '▶ 단어 보내기'}
        </button>
        <button className="btn bg-amber-500 py-6 text-slate-900" disabled={!live} onClick={() => socket.emit('detective:reveal')}>
          🔍 정답 공개
        </button>
        <button className="btn-danger py-6" disabled={idle} onClick={() => socket.emit('detective:stop')}>
          {game.status === 'revealed' ? '↺ 준비로 돌아가기' : '■ 정지'}
        </button>
      </section>
      {live && roundMode === 'music' && <PlayControls playing={game.playing} />}
      <p className="text-center text-sm text-slate-400">
        {live ? (roundMode === 'music' && !game.playing ? '⏸ 일시정지 — 정답 공개도 할 수 있습니다' : STATUS.live[roundMode]) : STATUS[game.status]}
        {game.status === 'revealed' && ' — 모든 참가자 화면에 가짜가 공개되었습니다'}
      </p>
    </>
  );
}

/** 음악 모드 진행 중: 일시정지 / 이어서 재생 / 처음부터 */
function PlayControls({ playing }) {
  return (
    <section className="grid grid-cols-3 gap-3">
      <button className="btn bg-slate-600 py-4" disabled={!playing} onClick={() => socket.emit('detective:pause')}>
        ⏸ 일시정지
      </button>
      <button className="btn bg-indigo-600 py-4" disabled={playing} onClick={() => socket.emit('detective:play', false)}>
        ▶ 이어서 재생
      </button>
      <button className="btn bg-indigo-800 py-4" onClick={() => socket.emit('detective:play', true)}>
        ⏮ 처음부터
      </button>
    </section>
  );
}

function Stepper({ label, value, min, max, disabled, onChange }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex-1 font-bold">{label}</span>
      <button className="btn-ghost w-12 px-0" disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <span className="w-14 text-center text-2xl font-black">{value}명</span>
      <button className="btn-ghost w-12 px-0" disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}

function MusicSettings({ game, disabled }) {
  const { tracks } = game;
  return (
    <section className="card flex flex-col gap-3">
      <h2 className="font-bold">곡 선택</h2>
      {tracks.length < 2 && (
        <p className="rounded-lg bg-rose-900/60 p-3 text-sm text-rose-100">
          곡이 2개 이상 필요합니다. 서버의 <code>public/sounds/tracks/</code> 폴더에 음원 파일을 넣고 이 화면을
          새로고침해 주세요.
        </p>
      )}
      <TrackPicker label="진짜 곡" color="text-emerald-300" tracks={tracks} value={game.realTrack} disabled={disabled} onChange={(v) => config({ realTrack: v })} />
      <TrackPicker label="가짜 곡" color="text-rose-300" tracks={tracks} value={game.fakeTrack} disabled={disabled} onChange={(v) => config({ fakeTrack: v })} />
      <p className="text-xs text-slate-400">
        곡을 고르면 참가자 폰이 자기 곡을 미리 받아 둡니다. 아래 기기 상태가 모두 "준비 완료"가 된 뒤 재생해 주세요.
      </p>
    </section>
  );
}

function TrackPicker({ label, color, tracks, value, disabled, onChange }) {
  const url = tracks.find((t) => t.file === value)?.url;
  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center gap-3">
        <span className={`w-16 shrink-0 font-bold ${color}`}>{label}</span>
        <select
          className="input py-2 text-base"
          value={value ?? ''}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value || null)}
        >
          <option value="">선택하세요</option>
          {tracks.map((t) => (
            <option key={t.file} value={t.file}>
              {t.title}
            </option>
          ))}
        </select>
      </label>
      {/* 진행자 기기에서 미리 들어 보기 */}
      {url && <audio className="h-9 w-full" controls preload="none" src={url} />}
    </div>
  );
}

function WordSettings({ game, disabled }) {
  return (
    <section className="card flex flex-col gap-3">
      <h2 className="font-bold">단어</h2>
      <WordInput label="진짜 단어" color="text-emerald-300" value={game.realWord} disabled={disabled} onSave={(v) => config({ realWord: v })} placeholder="예: 짜장면" />
      <WordInput label="가짜 단어" color="text-rose-300" value={game.fakeWord} disabled={disabled} onSave={(v) => config({ fakeWord: v })} placeholder="예: 짬뽕" />
      <p className="text-xs text-slate-400">
        비슷하지만 다른 단어일수록 재미있습니다. 단어는 [단어 보내기]를 누른 순간 참가자에게 전달됩니다.
      </p>
    </section>
  );
}

/** 입력을 마치면(포커스가 빠지면) 서버에 저장한다. 시작 버튼을 누를 때도 먼저 저장된다. */
function WordInput({ label, color, value, disabled, onSave, placeholder }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <label className="flex items-center gap-3">
      <span className={`w-20 shrink-0 font-bold ${color}`}>{label}</span>
      <input
        className="input"
        value={draft}
        maxLength={20}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft !== value && onSave(draft)}
      />
    </label>
  );
}

function Seats({ game, mode }) {
  const tracksChosen = !!game.round || (!!game.realTrack && !!game.fakeTrack);
  return (
    <section className="card flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">참가자 기기 상태</h2>
        <button
          className="text-xs text-slate-400 underline"
          onClick={() => window.confirm('모든 자리 선택을 초기화할까요?') && socket.emit('detective:clearSeats')}
        >
          자리 초기화
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {game.seats.map((s) => {
          const fake = (game.round?.fakeSeats ?? game.fakeSeats).includes(s.seat);
          const [label, color] = !s.taken
            ? ['미접속', 'text-slate-500']
            : !s.connected
              ? ['연결 끊김', 'text-rose-400']
              : mode === 'word'
                ? ['접속 중', 'text-emerald-400']
                : !s.ready
                  ? ['오디오 연결 전', 'text-amber-300']
                  : s.loaded
                    ? ['준비 완료', 'text-emerald-400']
                    : tracksChosen
                      ? ['음원 받는 중', 'text-amber-300']
                      : ['곡 선택 전', 'text-slate-400'];
          return (
            <div key={s.seat} className={`rounded-xl bg-slate-900 p-3 text-center ${fake ? 'ring-2 ring-rose-500' : ''}`}>
              <p className="text-2xl font-black">
                {s.seat}번{fake && <span className="ml-1 text-sm text-rose-400">가짜</span>}
              </p>
              <p className="truncate text-sm text-slate-300">{s.taken ? s.name : '-'}</p>
              <p className={`text-sm font-bold ${color}`}>{label}</p>
              {s.taken && (
                <button
                  className="mt-2 text-xs text-slate-400 underline"
                  onClick={() =>
                    window.confirm(`${s.seat}번 자리(${s.name})를 비울까요?`) && socket.emit('detective:clearSeat', s.seat)
                  }
                >
                  이 자리 비우기
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

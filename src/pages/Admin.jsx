import { useEffect, useState } from 'react';
import { socket, useStore } from '../lib/socket.js';
import { SCREENS } from '../lib/screens.js';
import { RULES } from '../lib/rules.js';
import DetectiveAdmin from './admin/DetectiveAdmin.jsx';
import GuessAdmin from './admin/GuessAdmin.jsx';
import SketchAdmin from './admin/SketchAdmin.jsx';
import ChainAdmin from './admin/ChainAdmin.jsx';
import BingoAdmin from './admin/BingoAdmin.jsx';
import BuzzerAdmin from './admin/BuzzerAdmin.jsx';
import RelayAdmin from './admin/RelayAdmin.jsx';
import MiniAdmin from './admin/MiniAdmin.jsx';
import ScoreAdmin from './admin/ScoreAdmin.jsx';
import DrawAdmin from './admin/DrawAdmin.jsx';
import GiftAdmin from './admin/GiftAdmin.jsx';
import QuickScore from './admin/QuickScore.jsx';
import AutoBackup from './admin/AutoBackup.jsx';
import MatchTeams from './admin/MatchTeams.jsx';

const TABS = [
  { id: 'detective', label: '🕵️ 진짜?가짜!', Panel: DetectiveAdmin },
  { id: 'guess', label: '🙈 양세찬', Panel: GuessAdmin },
  { id: 'sketch', label: '🎨 그림', Panel: SketchAdmin },
  { id: 'chain', label: '🖍️ 그림 릴레이', Panel: ChainAdmin },
  { id: 'bingo', label: '🔢 빙고', Panel: BingoAdmin },
  { id: 'buzzer', label: '🔔 버저', Panel: BuzzerAdmin },
  { id: 'relay', label: '🔗 줄줄이', Panel: RelayAdmin },
  { id: 'mini', label: '🎮 미니게임', Panel: MiniAdmin },
  { id: 'draw', label: '🎁 추첨', Panel: DrawAdmin },
  { id: 'gift', label: '🎀 선물교환', Panel: GiftAdmin },
  { id: 'score', label: '🏅 점수판', Panel: ScoreAdmin },
];
const PIN_KEY = 'adminPin';

/**
 * 무료 호스팅(Render)은 HTTP 요청이 15분 동안 없으면 서버를 재운다(실시간 연결만으로는 부족할 수 있음).
 * 잠들면 진행 중인 게임 상태가 사라지므로, 진행자 화면이 열려 있는 동안만 4분마다 가벼운 요청을 보낸다.
 * (진행자 한 명이면 충분하므로 참가자·보드 화면은 보내지 않는다)
 */
const KEEP_AWAKE_MS = 4 * 60 * 1000;
function useKeepAwakeServer() {
  useEffect(() => {
    const ping = () => fetch('/healthz', { cache: 'no-store' }).catch(() => {});
    const timer = setInterval(ping, KEEP_AWAKE_MS);
    return () => clearInterval(timer);
  }, []);
}

export default function Admin() {
  const connected = useStore('connected');
  const [authed, setAuthed] = useState(null); // null: 확인 중
  const [pin, setPin] = useState('');
  const [tab, setTab] = useState('detective');
  const [server, setServer] = useState(null); // { bootId, startedEmpty } 자동 백업용
  useKeepAwakeServer();

  const join = async (value) => {
    const res = await socket.emitWithAck('admin:join', value);
    if (res.ok) {
      sessionStorage.setItem(PIN_KEY, value);
      setServer({ bootId: res.bootId, startedEmpty: res.startedEmpty });
    }
    setAuthed(res.ok);
  };

  // 접속(재접속)할 때마다 관리자 권한을 다시 요청
  useEffect(() => {
    if (connected) join(sessionStorage.getItem(PIN_KEY) ?? '');
    else setAuthed(null);
  }, [connected]);

  if (authed === null) {
    return <main className="p-4 text-slate-400">서버에 연결하는 중…</main>;
  }

  if (!authed) {
    return (
      <main className="mx-auto w-full max-w-sm p-4">
        <form
          className="card flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            join(pin);
          }}
        >
          <h1 className="text-lg font-bold">진행자 PIN</h1>
          <input
            className="input"
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            autoFocus
          />
          <button className="btn-primary" disabled={!pin}>
            입장
          </button>
        </form>
      </main>
    );
  }

  const { Panel, label } = TABS.find((t) => t.id === tab);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
      {/* 서버가 다시 켜지면(bootId가 바뀌면) 새로 만들어 복구 여부를 다시 판단한다 */}
      {server && <AutoBackup key={server.bootId} server={server} />}
      <ScreenSender />
      <MatchTeams />
      {/* 어느 탭에서든 바로 점수를 줄 수 있게 위에 고정. 기록에는 지금 탭 이름이 남는다. */}
      <QuickScore note={label.replace(/^\S+\s/, '')} />
      <nav className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`btn px-2 ${tab === t.id ? 'bg-indigo-500' : 'bg-slate-800 text-slate-300'}`}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <Panel />
    </main>
  );
}

/** 모든 참가자의 폰을 고른 화면으로 이동시킨다. */
function ScreenSender() {
  const nav = useStore('nav');
  const current = nav?.screen ?? null;
  const board = nav?.board ?? null;
  const boardScreen = board ?? current ?? '/'; // 지금 보드에 떠 있는 화면
  const boardLabel = SCREENS.find((s) => s.path === boardScreen)?.label;

  return (
    <section className="card flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">📲 참가자 화면 보내기</h2>
        <button
          className="text-xs text-slate-400 underline disabled:no-underline disabled:opacity-50"
          disabled={current === null}
          onClick={() => socket.emit('nav:go', null)}
        >
          {current === null ? '지정 없음 (자유 이동)' : '지정 해제'}
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {SCREENS.map((s) => (
          <button
            key={s.path}
            onClick={() => socket.emit('nav:go', s.path)}
            className={`rounded-lg px-3 py-2 text-sm font-bold active:scale-95 ${
              current === s.path ? 'bg-amber-400 text-slate-900' : 'bg-slate-700'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-400">
        누르면 모든 참가자 폰이 그 화면으로 이동합니다. 같은 버튼을 다시 누르면 다른 화면으로 나간 사람을 다시 불러옵니다.
      </p>

      <div className="mt-2 flex items-center justify-between border-t border-slate-700 pt-3">
        <h2 className="font-bold">📺 공용 보드 화면</h2>
        <a className="text-xs text-slate-400 underline" href="/board" target="_blank" rel="noreferrer">
          보드 열기 (/board)
        </a>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => socket.emit('nav:board', null)}
          className={`rounded-lg px-3 py-2 text-sm font-bold active:scale-95 ${board === null ? 'bg-sky-400 text-slate-900' : 'bg-slate-700'}`}
        >
          🔗 참가자 화면 따라가기
        </button>
        {SCREENS.map((s) => (
          <button
            key={s.path}
            onClick={() => socket.emit('nav:board', s.path)}
            className={`rounded-lg px-3 py-2 text-sm font-bold active:scale-95 ${board === s.path ? 'bg-sky-400 text-slate-900' : 'bg-slate-700'}`}
          >
            {s.path === '/' ? 'QR 대기 화면' : s.label}
          </button>
        ))}
      </div>
      <button
        className={`btn py-3 ${nav?.rules ? 'bg-sky-400 text-slate-900' : 'bg-slate-700'}`}
        disabled={!RULES[boardScreen]}
        onClick={() => socket.emit('nav:rules', !nav?.rules)}
      >
        {!RULES[boardScreen]
          ? '📖 규칙 설명 (게임 화면일 때 쓸 수 있어요)'
          : nav?.rules
            ? `📖 규칙 설명 닫기 (${boardLabel})`
            : `📖 보드에 규칙 설명 띄우기 (${boardLabel})`}
      </button>
      <p className="text-xs text-slate-400">
        태블릿에서 <span className="font-mono">/board</span> 주소를 열어 두세요. 기본은 참가자 화면을 따라가며, 참가자 화면 지정이 없으면 접속 QR을 보여 줍니다.
        {board !== null && ' 지금은 보드만 따로 지정된 상태입니다.'} 규칙 설명은 대기 중에는 자동으로 보이고, 게임 중에도 위 버튼으로 띄울 수 있습니다(화면을 바꾸면 자동으로 닫힘).
      </p>
    </section>
  );
}

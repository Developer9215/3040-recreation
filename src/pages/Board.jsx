// 공용 보드: 앞에 세워 둔 태블릿에 띄우는 화면. 진행자가 지정한 화면(없으면 참가자 화면)을 따라가며,
// 모두가 봐도 되는 정보만 크게 보여 준다. 참가자로 등록되지 않는다.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { serverNow, useStore } from '../lib/socket.js';
import { SCREENS, seconds } from '../lib/screens.js';
import MarbleRace from '../components/MarbleRace.jsx';
import Confetti from '../components/Confetti.jsx';
import GiftCard, { Snow } from '../components/GiftCard.jsx';
import SketchCanvas from '../components/SketchCanvas.jsx';
import ChainBook from '../components/ChainBook.jsx';
import { FaceHead, StickAvatar } from '../components/Avatar.jsx';
import SlashIntro from '../components/SlashIntro.jsx';
import { BalloonStage, NpcDemo } from '../components/BalloonStage.jsx';
import { RULES, RULE_STORES } from '../lib/rules.js';
import { MATCH_SCREENS, matchLabel } from '../lib/match.js';

const TITLES = {
  '/detective': '🕵️ 명탐정 게임: 진짜? 가짜!',
  '/guess': '🙈 양세찬 게임',
  '/sketch': '🎨 그림 맞히기',
  '/chain': '🖍️ 그림 릴레이',
  '/bingo': '🔢 디지털 빙고',
  '/buzzer': '🔔 버저',
  '/relay': '🔗 줄줄이 말해요',
  '/mini/tap': '👆 터치 대결',
  '/mini/reaction': '⚡ 반응속도 대결',
  '/mini/timing': '⏱ 감으로 초 맞히기',
  '/mini/balloon': '🎈 풍선 버티기',
  '/mini/poll': '🗳 투표',
  '/draw': '🎁 경품 추첨',
  '/gift': '🎀 선물교환식',
  '/scores': '🏅 점수판',
};
const BOARDS = {
  '/detective': DetectiveBoard,
  '/guess': GuessBoard,
  '/sketch': SketchBoard,
  '/chain': ChainBoard,
  '/bingo': BingoBoard,
  '/buzzer': BuzzerBoard,
  '/relay': RelayBoard,
  '/mini/tap': TapBoard,
  '/mini/reaction': ReactionBoard,
  '/mini/timing': TimingBoard,
  '/mini/balloon': BalloonBoard,
  '/mini/poll': PollBoard,
  '/draw': DrawBoard,
  '/gift': GiftBoard,
  '/scores': ScoreBoard,
};
const joinUrl = () => `${location.origin}/`;

export default function Board() {
  const nav = useStore('nav');
  const connected = useStore('connected');

  const screen = nav?.board ?? nav?.screen ?? '/';
  const Game = BOARDS[screen];
  const title = TITLES[screen] ?? '🎉 다함께 레크리에이션';
  // 진행자가 [규칙 설명 띄우기]를 누르면 게임 화면 대신 규칙을 크게 보여 준다
  const showRules = !!nav?.rules && !!RULES[screen];

  return (
    <div className="flex h-dvh flex-col gap-4 overflow-hidden bg-slate-950 p-6">
      <header className="flex shrink-0 items-center gap-4">
        <h1 className="min-w-0 flex-1 truncate text-4xl font-black">
          {title}
          {showRules && <span className="ml-3 text-3xl text-sky-300">📖 게임 규칙</span>}
        </h1>
        {nav?.teams && MATCH_SCREENS.includes(screen) && (
          <span className="shrink-0 rounded-2xl bg-indigo-600 px-4 py-2 text-2xl font-black">⚔️ {matchLabel(nav.teams)}</span>
        )}
        <FullscreenButton />
        <span className={`text-sm ${connected ? 'text-emerald-400' : 'text-rose-400'}`}>●</span>
        {Game && (
          <div className="flex items-center gap-2 rounded-xl bg-white p-1.5">
            <QR size={88} />
            <span className="pr-1 text-xs font-bold text-slate-900">
              접속
              <br />
              QR
            </span>
          </div>
        )}
      </header>
      <main className="flex min-h-0 flex-1 flex-col">{showRules ? <RulesView key={screen} path={screen} /> : Game ? <Game /> : <Lobby />}</main>
    </div>
  );
}

function FullscreenButton() {
  const [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const onChange = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const el = document.documentElement;
  const request = el.requestFullscreen ?? el.webkitRequestFullscreen;
  if (full || !request) return null;
  return (
    <button className="rounded-lg bg-slate-800 px-3 py-2 text-sm text-slate-300" onClick={() => request.call(el)?.catch?.(() => {})}>
      ⛶ 전체 화면
    </button>
  );
}

function QR({ size }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    QRCode.toDataURL(joinUrl(), { margin: 1, width: 512 }).then(setSrc, () => setSrc(null));
  }, []);
  if (!src) return <div style={{ width: size, height: size }} />;
  return <img src={src} alt="접속 QR 코드" width={size} height={size} style={{ imageRendering: 'pixelated' }} />;
}

function useNow(active, interval = 100) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(serverNow()), interval);
    return () => clearInterval(timer);
  }, [active, interval]);
  return now;
}

const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;

function Big({ children, className = '' }) {
  return <div className={`flex flex-1 flex-col items-center justify-center text-center ${className}`}>{children}</div>;
}

function Waiting({ text, sub }) {
  return (
    <Big>
      <p className="text-6xl font-black">{text}</p>
      {sub && <p className="mt-6 text-3xl text-slate-400">{sub}</p>}
    </Big>
  );
}

/** 부정출발한 사람 (버저·줄줄이 말해요). key를 바꿔 새 이름이 생길 때마다 흔든다 */
function FoulLine({ names }) {
  if (!names?.length) return null;
  return (
    <p key={names.join(',')} className="animate-[shake_0.4s_ease-in-out] text-center text-4xl font-black text-rose-400">
      🚫 부정출발! {names.join(', ')} <span className="text-2xl text-slate-400">— 2초 동안 버저 정지</span>
    </p>
  );
}

/** 큰 순위표. rows: [{ rank, label, value, highlight, dim }] */
function BigRank({ rows, limit = 10 }) {
  const medal = ['🥇', '🥈', '🥉'];
  const theme = useStore('avatar')?.theme;
  return (
    <ol className="flex min-h-0 flex-col gap-2 overflow-hidden">
      {rows.slice(0, limit).map((r, i) => (
        <li
          key={i}
          className={`flex items-center gap-4 rounded-2xl px-5 py-3 ${r.highlight ? 'bg-amber-400 text-slate-900' : 'bg-slate-800'} ${r.dim ? 'opacity-50' : ''}`}
        >
          <span className="w-16 shrink-0 text-center text-3xl font-black">{r.rank ? (medal[r.rank - 1] ?? `${r.rank}등`) : '-'}</span>
          {r.face && <FaceHead person={r.face} theme={theme} size={52} />}
          <span className="min-w-0 flex-1 truncate text-3xl font-black">{r.label}</span>
          <span className="font-mono text-2xl font-bold">{r.value}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * 미니게임 결과: 1등이 사람(얼굴 있음)이면 왼쪽에 1등 졸라맨이 크게 만세, 오른쪽에 순위표.
 * 1등이 팀이거나 공동 1등이 여러 명이면 첫 번째 사람만 크게 보여 준다.
 */
function WinnerRank({ rows }) {
  const theme = useStore('avatar')?.theme;
  const top = rows[0];
  if (!top?.face || top.rank !== 1) return <BigRank rows={rows} />;
  const ties = rows.filter((r) => r.rank === 1).length;
  return (
    <div className="flex min-h-0 flex-1 gap-8">
      <div className="flex w-[34%] shrink-0 flex-col items-center justify-center gap-3 rounded-3xl bg-gradient-to-b from-amber-500/30 to-slate-900 p-4">
        <p className="text-4xl font-black text-amber-300">🥇 1등{ties > 1 ? ` (공동 ${ties}명)` : ''}</p>
        <StickAvatar person={top.face} theme={theme} pose="cheer" size={Math.min(window.innerHeight * 0.3, window.innerWidth * 0.2)} />
        <p className="max-w-full truncate text-5xl font-black">{top.label}</p>
        <p className="font-mono text-3xl font-bold text-amber-200">{top.value}</p>
      </div>
      <div className="flex min-h-0 flex-1 flex-col justify-center">
        <BigRank rows={rows} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 규칙 설명
const NUMS = ['①', '②', '③', '④', '⑤', '⑥'];
const MIN_SCALE = 0.6;

/**
 * 글자가 칸을 넘치지 않게 크기 배율을 맞춘다. [data-fit] 칸 중 하나라도 넘치면 배율을 5%씩 줄인다.
 * 내용(key)이 바뀌거나 화면 크기가 바뀌면 원래 크기부터 다시 맞춘다.
 */
function useFitScale(key) {
  const ref = useRef(null);
  const [fit, setFit] = useState({ key, scale: 1 });
  const scale = fit.key === key ? fit.scale : 1;
  useEffect(() => {
    const onResize = () => setFit({ key, scale: 1 });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [key]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || scale <= MIN_SCALE) return;
    const over = [...el.querySelectorAll('[data-fit]')].some((s) => s.scrollHeight > s.clientHeight + 1);
    if (over) setFit({ key, scale: Math.round((scale - 0.05) * 100) / 100 });
  });
  return { ref, scale };
}

/** 게임 규칙을 크게 보여 준다 (src/lib/rules.js). footer: 아래에 붙일 안내(참가 인원 등) */
function RulesView({ path, footer }) {
  const state = useStore(RULE_STORES[path]);
  const rule = RULES[path]?.(state);
  const fit = useFitScale(JSON.stringify(rule ?? null));
  if (!rule) return null;
  const side = [
    rule.judge && { title: '⚖️ 판정', color: 'text-rose-300', items: rule.judge },
    rule.score && { title: '🏅 점수', color: 'text-emerald-300', items: rule.score },
  ].filter(Boolean);
  // 글자 크기는 em 단위: 내용이 칸을 넘치면 useFitScale이 전체 크기를 조금씩 줄인다
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5">
      <div ref={fit.ref} style={{ fontSize: `${fit.scale}rem` }} className={`grid min-h-0 flex-1 gap-5 ${side.length ? 'md:grid-cols-2' : ''}`}>
        <section data-fit className="flex min-h-0 flex-col gap-[0.8em] overflow-hidden rounded-3xl bg-slate-800 p-7">
          <h2 className="text-[1.875em] font-black text-sky-300">🎮 이렇게 해요</h2>
          <ol className="flex flex-col gap-[0.6em]">
            {rule.how.map((t, i) => (
              <li key={i} className="flex gap-3 text-[1.875em] leading-snug font-bold break-keep">
                <span className="shrink-0 text-amber-300">{NUMS[i]}</span>
                <span>{t}</span>
              </li>
            ))}
          </ol>
        </section>
        {side.length > 0 && (
          <div data-fit className="flex min-h-0 flex-col gap-5 overflow-hidden">
            {side.map((box) => (
              <section key={box.title} className="flex shrink-0 flex-col gap-[0.5em] rounded-3xl bg-slate-900 p-6 ring-1 ring-slate-700">
                <h2 className={`text-[1.5em] font-black ${box.color}`}>{box.title}</h2>
                <ul className="flex flex-col gap-[0.4em]">
                  {box.items.map((t, i) => (
                    <li key={i} className="flex gap-2 text-[1.5em] leading-snug break-keep text-slate-200">
                      <span className="shrink-0 text-slate-500">•</span>
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
      {footer && <div className="shrink-0 text-center text-3xl font-black text-emerald-400">{footer}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- 대기 화면
function Lobby() {
  const avatar = useStore('avatar');
  const [area, setArea] = useState(null);
  const people = avatar?.people ?? [];
  const n = people.length;
  // 입장한 사람이 없으면 QR을 크게, 있으면 QR을 위로 올리고 아래에 졸라맨을 세운다
  if (!n) {
    return (
      <div className="flex flex-1 items-center justify-center gap-12">
        <div className="rounded-3xl bg-white p-4">
          <QR size={Math.min(window.innerHeight * 0.55, window.innerWidth * 0.4)} />
        </div>
        <LobbyText />
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 gap-5">
      <div className="flex w-[26%] shrink-0 flex-col items-center justify-center gap-4 text-center">
        <div className="rounded-3xl bg-white p-3">
          <QR size={Math.min(window.innerHeight * 0.36, window.innerWidth * 0.2)} />
        </div>
        <p className="text-3xl leading-tight font-black">📱 QR을 찍어 접속!</p>
        <p className="font-mono text-xl break-all text-amber-300">{joinUrl().replace(/^https?:\/\//, '').replace(/\/$/, '')}</p>
        <p className="text-lg text-slate-400">이름을 입력하고 📸 얼굴을 찍으면 캐릭터가 등장해요</p>
        <p className="text-4xl font-black text-emerald-400">참가자 {n}명</p>
      </div>
      <LobbyStage onSize={setArea}>
        {avatar?.theme === 'christmas' && <Snow />}
        {area &&
          people.map((p) => <LobbyAvatar key={`${p.name}|${p.team}`} person={p} theme={avatar.theme} size={fitSize(n, area)} />)}
      </LobbyStage>
    </div>
  );
}

// 졸라맨 한 명이 차지하는 높이 = 그림(가로 × 196/130) + 이름표
const avatarHeight = (s) => (s * 196) / 130 + Math.max(14, s * 0.17) + 10;
/** n명이 모두 들어가는 가장 큰 졸라맨 가로 크기 */
function fitSize(n, { width, height }) {
  for (let s = 150; s > 40; s -= 4) {
    const perRow = Math.max(1, Math.floor((width - 32) / (s + 8)));
    if (Math.ceil(n / perRow) * avatarHeight(s) <= height - 24) return s;
  }
  return 40;
}

/** 졸라맨들이 서는 무대. 크기가 바뀌면 알려 준다 */
function LobbyStage({ onSize, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => onSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onSize]);
  return (
    <div ref={ref} className="relative flex min-h-0 flex-1 flex-wrap content-end items-end justify-center gap-x-2 overflow-hidden rounded-3xl bg-gradient-to-b from-slate-900 to-indigo-950/60 px-4 pt-6 pb-3">
      {children}
    </div>
  );
}

function LobbyText() {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-5xl leading-tight font-black">
        📱 휴대폰 카메라로
        <br />
        QR을 찍어 접속하세요
      </p>
      <p className="font-mono text-3xl text-amber-300">{joinUrl().replace(/^https?:\/\//, '').replace(/\/$/, '')}</p>
      <p className="text-2xl text-slate-400">이름을 입력하고 📸 얼굴을 찍으면 캐릭터가 등장해요</p>
    </div>
  );
}

/** 입장 화면의 졸라맨 하나: 처음 나타날 때 오른쪽에서 뛰어 들어온다 */
function LobbyAvatar({ person, theme, size }) {
  const [running, setRunning] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setRunning(false), 1300);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="av-enter flex flex-col items-center" style={{ width: size }}>
      <StickAvatar person={person} theme={theme} pose={running ? 'run' : 'stand'} size={size} />
      <span className="-mt-1 max-w-full truncate rounded-full bg-slate-950/70 px-2 text-center font-bold" style={{ fontSize: Math.max(14, size * 0.17) }}>
        {person.name}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------- 명탐정 게임
function DetectiveBoard() {
  const d = useStore('detective');
  const now = useNow(d?.status === 'live' && !!d?.startAt, 200);
  if (!d) return null;

  if (d.status === 'revealed' && d.reveal) {
    const { fakes, real, fake } = d.reveal;
    return (
      <Big className="gap-8">
        <p className="text-4xl font-bold text-slate-300">가짜는…</p>
        <p className="text-8xl font-black text-rose-400">
          {fakes.map((f) => `${f.seat}번 ${f.name}`).join(', ')}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-6 text-left">
          <div className="rounded-3xl bg-emerald-800 p-6">
            <p className="text-2xl text-emerald-200">진짜 {d.mode === 'music' ? '곡' : '단어'}</p>
            <p className="mt-2 text-5xl font-black">{real}</p>
          </div>
          <div className="rounded-3xl bg-rose-800 p-6">
            <p className="text-2xl text-rose-200">가짜 {d.mode === 'music' ? '곡' : '단어'}</p>
            <p className="mt-2 text-5xl font-black">{fake}</p>
          </div>
        </div>
      </Big>
    );
  }

  let banner = `${d.mode === 'music' ? '🎧 음악 모드' : '💬 단어 모드'} · 진행자가 알려 준 자리 번호를 폰에서 선택하세요`;
  if (d.status === 'live') {
    if (d.mode === 'word') banner = '💬 자기 단어를 확인하고, 한 명씩 돌아가며 설명해 주세요';
    else if (!d.playing) banner = '⏸ 잠시 멈춤 — 가짜는 누구일까요? 다시 들어 보고 싶으면 진행자에게!';
    else if (d.startAt && now < d.startAt) banner = `🎵 ${Math.ceil((d.startAt - now) / 1000)}초 후 재생!`;
    else banner = '🎵 음악에 맞춰 춤을 춰 주세요! 가짜는 누구일까요?';
  }

  const cols = d.seats.length <= 4 ? 'grid-cols-4' : d.seats.length <= 8 ? 'grid-cols-4' : 'grid-cols-6';
  return (
    <div className="flex flex-1 flex-col gap-6">
      <p className={`rounded-2xl p-5 text-center text-4xl font-black ${d.status === 'live' ? 'bg-indigo-600' : 'bg-slate-800'}`}>{banner}</p>
      <div className={`grid flex-1 content-center gap-4 ${cols}`}>
        {d.seats.map((s) => (
          <div key={s.seat} className={`rounded-3xl p-5 text-center ${s.taken ? 'bg-slate-700' : 'bg-slate-900 text-slate-600'}`}>
            <p className="text-6xl font-black">{s.seat}번</p>
            <p className="mt-2 truncate text-2xl font-bold">
              {s.taken ? s.name : '비어 있음'}
              {s.taken && !s.connected && ' ⚠'}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 양세찬 게임
function GuessBoard() {
  const g = useStore('guess');
  const now = useNow(g?.status === 'playing' && !!g?.endAt, 250);
  if (!g) return null;

  if (g.status === 'idle') return <RulesView path="/guess" footer={`폰에서 [양세찬 게임] 화면을 열어 주세요 · 참가 신청 ${g.joinedCount}명`} />;

  if (g.status === 'writing') {
    return (
      <Big className="gap-8">
        <p className="text-6xl font-black">🖊 제시어를 정하는 중…</p>
        <p className="text-5xl font-black text-amber-300">
          {g.written} / {g.total}명 완료
        </p>
        <div className="h-8 w-2/3 overflow-hidden rounded-full bg-slate-800">
          <div className="h-full bg-amber-400 transition-all" style={{ width: `${(g.written / g.total) * 100}%` }} />
        </div>
        <p className="text-2xl text-slate-400">자기 폰에 뜬 사람의 제시어를 입력해 주세요. 그 사람에게는 보이지 않아요!</p>
      </Big>
    );
  }

  const ended = g.status === 'ended';
  const left = g.endAt ? Math.max(0, g.endAt - now) : null;
  return (
    <div className="flex min-h-0 flex-1 gap-6">
      <div className="flex w-2/5 shrink-0 flex-col gap-4">
        {ended && <p className="text-center text-5xl font-black text-amber-300">🏁 게임 종료</p>}
        {!ended && left !== null && (
          <p className={`text-center font-mono text-8xl font-black ${left < 30000 ? 'text-rose-400' : ''}`}>{clock(left)}</p>
        )}
        {!ended && (
          <p className="text-center text-4xl font-black">
            맞힌 사람 {g.solvedCount} / {g.total}
          </p>
        )}
        {g.teams ? (
          <BigRank
            rows={g.teams.map((t) => ({
              rank: t.rank,
              label: t.name,
              value: `${t.points}점 · ${t.solved}/${t.members}`,
              highlight: ended && t.rank === 1,
            }))}
          />
        ) : (
          <BigRank
            rows={[...g.players]
              .filter((p) => p.points || ended) // 출제 점수만 받은 사람도 순위에 나온다
              .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity))
              .map((p) => ({ rank: p.rank, label: p.name, value: `${p.points}점${p.solved ? ' · 맞힘' : ''}`, highlight: ended && p.rank === 1, dim: !p.points }))}
          />
        )}
      </div>
      <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-3 content-start gap-3 overflow-hidden">
        {g.players.map((p) => (
          <div key={p.no} className={`rounded-2xl p-4 text-center ${p.solved ? 'bg-emerald-700' : 'bg-slate-800'}`}>
            <p className="truncate text-xl text-slate-300">
              {p.name}
              {p.team && ` · ${p.team}`}
            </p>
            <p className="mt-1 truncate text-3xl font-black">{p.word ?? (p.solved ? '✓ 맞힘' : '❓')}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 그림 맞히기
/** 결과표: 출제 점수(개수) / 정답 점수(개수) / 합계. 팀전은 그린 사람 점수가 없어 정답만 */
function SketchResultTable({ standings, team }) {
  const medal = ['🥇', '🥈', '🥉'];
  const cell = (points, count) => (
    <>
      {points}점 <span className="text-xl opacity-60">({count}개)</span>
    </>
  );
  return (
    <table className="w-full border-separate border-spacing-y-2 text-3xl">
      <thead>
        <tr className="text-xl text-slate-400">
          <th className="w-20" />
          <th className="text-left">{team ? '팀' : '이름'}</th>
          {!team && <th className="w-56">✏️ 출제</th>}
          <th className="w-56">🎯 정답</th>
          <th className="w-40">합계</th>
        </tr>
      </thead>
      <tbody>
        {standings.slice(0, 8).map((x, i) => (
          <tr key={i} className={x.rank === 1 ? 'bg-amber-400 text-slate-900' : 'bg-slate-800'}>
            <td className="rounded-l-2xl py-3 text-center font-black">{medal[x.rank - 1] ?? `${x.rank}등`}</td>
            <td className="max-w-0 truncate font-black">{x.name}</td>
            {!team && <td className="text-center font-bold">{cell(x.drawPoints, x.drawn)}</td>}
            <td className="text-center font-bold">{cell(x.solvePoints, x.solved)}</td>
            <td className="rounded-r-2xl text-center font-mono font-black">{x.points}점</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 그림 릴레이: 진행 중에는 차례·남은 시간·팀별 완료 수, 끝나면 스케치북을 한 장씩 크게 공개 */
function ChainBoard() {
  const g = useStore('chain');
  const now = useNow(g?.status === 'play', 250);
  if (!g) return null;
  if (g.status === 'idle') return <Waiting text="📒 곧 스케치북을 나눠 드려요" sub="폰에서 [그림 릴레이] 화면을 열고 기다려 주세요" />;
  if (g.status === 'reveal') return <ChainBook reveal={g.reveal} round={g.round} board />;
  const left = Math.max(0, Math.ceil((g.deadline - now) / 1000));
  const draw = g.kind === 'draw';
  return (
    <Big className="gap-8">
      <p className="text-4xl font-bold text-slate-300">
        {g.step + 1} / {g.steps} 번째 차례
      </p>
      <p className="text-8xl font-black">{draw ? '✏️ 받은 것을 그려요!' : '📝 그림을 보고 적어요!'}</p>
      <p className={`font-mono text-[10rem] leading-none font-black ${left <= 10 ? 'animate-pulse text-rose-400' : 'text-amber-300'}`}>{left}</p>
      <div className="flex flex-wrap justify-center gap-4">
        {g.teams.map((t) => (
          <div key={t.name} className="sketch-page min-w-56 px-6 pt-4 pb-3 text-slate-900">
            <p className="text-3xl font-black">{t.name}</p>
            <p className="text-2xl">{t.active ? `${'📒'.repeat(t.done)}${'✏️'.repeat(t.size - t.done)}` : '🙌 다 돌았어요'}</p>
            {t.active && <p className="text-xl font-bold text-slate-500">{t.done}/{t.size}명 완료</p>}
          </div>
        ))}
      </div>
      <p className="text-2xl text-slate-400">글자·숫자는 그리면 안 돼요 · 다른 사람 폰을 보지 마세요!</p>
    </Big>
  );
}

function SketchBoard() {
  const s = useStore('sketch');
  const drawing = s?.status === 'drawing';
  const now = useNow(drawing, 250);
  if (!s) return null;

  if (s.status === 'idle') return <RulesView path="/sketch" footer={`폰에서 [그림 맞히기] 화면을 열어 주세요 · 참가 신청 ${s.joinedCount}명`} />;

  const team = s.mode === 'team';
  const rows = s.standings.map((x) => ({
    rank: x.rank,
    label: x.name,
    value: `${x.points}점`,
    highlight: s.status === 'ended' && x.rank === 1,
  }));

  if (s.status === 'ended') {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-6">
        <p className="text-center text-6xl font-black text-amber-300">🏁 그림 맞히기 결과</p>
        <SketchResultTable standings={s.standings} team={team} />
      </div>
    );
  }

  const { turn } = s;
  const left = turn.endAt ? Math.max(0, turn.endAt - now) : 0;
  return (
    <div className="flex min-h-0 flex-1 gap-6">
      <div className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center">
        <div className="aspect-[4/3] max-h-full w-full max-w-full" style={{ maxWidth: 'calc((100dvh - 9rem) * 4 / 3)' }}>
          {s.status === 'choosing' ? (
            <div className="flex h-full flex-col items-center justify-center rounded-2xl bg-slate-800 text-center">
              <p className="text-8xl">🤔</p>
              <p className="mt-6 text-5xl font-black">{turn.drawer}님이 제시어를 고르는 중…</p>
              {team && <p className="mt-4 text-3xl text-slate-300">{turn.drawerTeam} 팀원만 맞힐 수 있어요</p>}
            </div>
          ) : (
            <SketchCanvas turn={turn.no} className="h-full rounded-2xl" />
          )}
        </div>
        {s.status === 'reveal' && (
          <div className="absolute inset-x-0 bottom-6 mx-auto w-fit animate-[pop-in_0.5s_ease-out] rounded-3xl bg-slate-900/90 px-10 py-5 text-center shadow-2xl ring-4 ring-amber-400">
            <p className="text-3xl text-slate-300">정답</p>
            <p className="text-7xl font-black text-amber-300">{turn.word}</p>
            <p className="mt-2 text-3xl font-bold">
              {turn.solver ? `🎉 ${turn.solver}${turn.solverTeam ? ` (${turn.solverTeam})` : ''} 정답!` : turn.endedBy === 'timeout' ? '⏰ 시간 종료' : '⏭ 넘어감'}
            </p>
          </div>
        )}
      </div>
      <div className="flex w-[30%] shrink-0 flex-col gap-4">
        <p className="text-center text-2xl text-slate-400">
          {turn.no} / {s.totalTurns}번째
        </p>
        <p className="truncate text-center text-4xl font-black">
          ✏️ {turn.drawer}
          {turn.drawerTeam && <span className="text-2xl text-slate-400"> · {turn.drawerTeam}</span>}
        </p>
        {drawing && (
          <>
            <p className={`text-center font-mono text-7xl font-black ${left < 10000 ? 'text-rose-400' : ''}`}>{Math.ceil(left / 1000)}</p>
            {turn.hint ? (
              <p className="text-center font-mono text-5xl font-black tracking-[0.3em] text-amber-300">{turn.hint}</p>
            ) : (
              <p className="text-center text-2xl font-bold text-slate-400">힌트는 잠시 후에</p>
            )}
          </>
        )}
        <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
          {[...s.feed].reverse().slice(0, 6).map((f, i) => (
            <li key={i} className={`truncate rounded-xl px-4 py-2 text-2xl ${f.correct ? 'bg-emerald-700 font-black' : 'bg-slate-800 text-slate-300'}`}>
              {f.correct ? `🎉 ${f.name} 정답!` : `${f.name}: ${f.text}`}
            </li>
          ))}
        </ul>
        <BigRank rows={rows} limit={4} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 줄줄이 말해요
function RelayBoard() {
  const r = useStore('relay');
  if (!r) return null;
  const { status, question, current, lastFail, winner } = r;

  if (status === 'idle' || !question) {
    return (
      <RulesView
        path="/relay"
        footer={
          <div className="flex flex-col items-center gap-3">
          <FoulLine names={r.fouls} />
          <div className="flex flex-wrap justify-center gap-3">
            {r.teams.map((t) => (
              <span key={t.name} className="rounded-2xl bg-slate-800 px-6 py-2 text-3xl font-bold text-slate-100">
                {t.name} <span className="text-slate-400">{t.size}명</span>
              </span>
            ))}
          </div>
          </div>
        }
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-8 text-center">
      <div>
        <p className="text-3xl text-slate-400">{question.corner}</p>
        <p className="mt-2 text-7xl font-black break-keep">{question.text}</p>
      </div>
      {status === 'open' && (
        <>
          <p className="animate-pulse text-6xl font-black text-rose-400">🔔 버저를 누르세요!</p>
          {lastFail && <p className="text-4xl font-bold text-rose-300">땡! {lastFail} — 먼저 누르는 팀이 다시 도전!</p>}
        </>
      )}
      {status === 'relay' && (
        <>
          <p className="text-6xl font-black text-amber-300">
            🔗 {current.team} <span className="text-4xl text-slate-300">도전 중</span>
          </p>
          <p className="text-4xl font-bold text-slate-300">순서대로 이어 말해 주세요! 진행자가 듣고 판정해요</p>
        </>
      )}
      {status === 'done' && (
        <div className="animate-[pop-in_0.5s_ease-out]">
          {winner ? (
            <>
              <p className="text-8xl font-black text-amber-300">🏆 {winner} 성공!</p>
            </>
          ) : (
            <p className="text-6xl font-black text-slate-300">이번 문제는 성공한 팀이 없어요</p>
          )}
        </div>
      )}
      {status !== 'open' && <FoulLine names={r.fouls} />}
      {status === 'done' && winner && <Confetti />}
    </div>
  );
}

// ---------------------------------------------------------------- 빙고
function BingoBoard() {
  const b = useStore('bingo');
  if (!b) return null;
  const called = new Set(b.called);
  const last = b.called.at(-1);
  const cols = b.max <= 25 ? 'grid-cols-5' : 'grid-cols-10';

  return (
    <div className="flex min-h-0 flex-1 gap-6">
      <div className="flex w-1/3 shrink-0 flex-col items-center justify-center gap-4 rounded-3xl bg-slate-800 p-6">
        <p className="text-3xl text-slate-300">방금 부른 숫자</p>
        <p className="text-[10rem] leading-none font-black text-amber-300">{last ?? '-'}</p>
        <p className="text-2xl text-slate-400">
          {b.called.length}개 호출 · 목표 {b.target}줄
        </p>
        {b.shouts.length > 0 && (
          <div className="mt-4 w-full">
            <p className="text-center text-3xl font-black text-emerald-400">🎉 빙고!</p>
            <ol className="mt-2 flex flex-col gap-1">
              {b.shouts.slice(0, 5).map((s, i) => (
                <li key={i} className="truncate rounded-xl bg-emerald-700 px-4 py-2 text-2xl font-bold">
                  {i + 1}. {s.name}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
      <div className={`grid min-h-0 flex-1 gap-2 ${cols}`}>
        {Array.from({ length: b.max }, (_, i) => i + 1).map((n) => (
          <div
            key={n}
            className={`flex items-center justify-center rounded-xl font-black ${b.max <= 25 ? 'text-5xl' : b.max <= 50 ? 'text-3xl' : 'text-xl'} ${
              n === last ? 'bg-amber-400 text-slate-900' : called.has(n) ? 'bg-indigo-600' : 'bg-slate-900 text-slate-600'
            }`}
          >
            {n}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 버저
function BuzzerBoard() {
  const z = useStore('buzzer');
  if (!z) return null;
  const q = z.question;
  if (!q) return <BuzzerState z={z} />;
  // 스피드 퀴즈: 위에 문제(정답 공개 시 정답), 아래에 버저 상태
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5">
      <div className="rounded-3xl bg-indigo-800 px-8 py-6 text-center">
        <p className="text-2xl text-indigo-200">⚡ 스피드 퀴즈 · {q.corner}</p>
        <p className="mt-2 text-6xl leading-tight font-black break-keep">{q.text}</p>
        {q.answer && <p className="mt-4 animate-[pop-in_0.4s_ease-out] text-6xl font-black text-amber-300">💡 {q.answer}</p>}
      </div>
      <BuzzerState z={z} compact />
    </div>
  );
}

/** 버저 상태: 대기 / 지금 누르세요 / 1등 (compact: 문제 아래 작게) */
function BuzzerState({ z, compact = false }) {
  const [first, ...rest] = z.presses;
  if (z.status === 'locked') {
    return (
      <Big className="gap-6">
        <p className={`${compact ? 'text-5xl' : 'text-6xl'} font-black`}>잠시 기다려 주세요</p>
        <p className="text-3xl text-slate-400">진행자가 버저를 열면 누를 수 있어요 · 미리 누르면 2초 동안 정지!</p>
        <FoulLine names={z.fouls} />
      </Big>
    );
  }
  if (!first) {
    return (
      <Big className="gap-4 rounded-3xl bg-emerald-600">
        <p className={`${compact ? 'text-7xl' : 'text-9xl'} font-black`}>🔔 지금 누르세요!</p>
      </Big>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex min-h-0 flex-1 gap-6">
        <Big className="rounded-3xl bg-amber-400 text-slate-900">
          <p className={`${compact ? 'text-4xl' : 'text-5xl'} font-bold`}>🥇 1등</p>
          <p className={`mt-4 ${compact ? 'text-7xl' : 'text-9xl'} font-black`}>{first.name}</p>
        </Big>
        {rest.length > 0 && (
          <ol className="flex w-1/3 flex-col gap-2 overflow-hidden">
            {rest.slice(0, compact ? 4 : 8).map((p) => (
              <li key={p.rank} className="flex items-center gap-3 rounded-2xl bg-slate-800 px-4 py-3 text-2xl">
                <span className="w-12 font-black">{p.rank}등</span>
                <span className="min-w-0 flex-1 truncate font-bold">{p.name}</span>
                <span className="font-mono text-lg text-slate-400">+{seconds(p.diffMs)}초</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <FoulLine names={z.fouls} />
    </div>
  );
}

// ---------------------------------------------------------------- 미니게임
function TapBoard() {
  const t = useStore('tap');
  const running = t?.status === 'running';
  const now = useNow(running);
  if (!t) return null;
  if (t.status === 'idle') return <RulesView path="/mini/tap" footer={`폰에서 [터치 대결] 화면을 열어 주세요 · 참가 ${t.players}명`} />;
  if (t.status === 'ended') {
    return (
      <WinnerRank
        rows={t.ranking.map((e) => ({
          rank: e.rank,
          face: e.face,
          label: e.isTeam ? `${e.name} (${e.members}명)` : e.name,
          value: `${t.mode === 'team' ? '평균 ' : ''}${e.value}회`,
          highlight: e.rank === 1,
        }))}
      />
    );
  }
  if (now < t.startAt) return <Waiting text={Math.ceil((t.startAt - now) / 1000)} sub="준비하세요!" />;
  if (now < t.endAt) {
    return (
      <Big className="rounded-3xl bg-rose-600">
        <p className="font-mono text-[10rem] leading-none font-black">{((t.endAt - now) / 1000).toFixed(1)}</p>
        <p className="mt-6 text-6xl font-black">화면을 마구 터치하세요!</p>
      </Big>
    );
  }
  return <Waiting text="집계 중…" />;
}

// 발도술 연출을 이미 보여 준 판. 보드 화면을 오가도 같은 판은 다시 재생하지 않는다(새로고침하면 다시 재생).
let slashPlayedRound = null;
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function ReactionBoard() {
  const r = useStore('reaction');
  const theme = useStore('avatar')?.theme;
  const [, setPlayed] = useState(slashPlayedRound);
  if (!r) return null;
  if (r.status === 'idle') return <RulesView path="/mini/reaction" footer="폰에서 [반응속도] 화면을 열어 주세요" />;
  if (r.status === 'waiting') {
    return (
      <Big className="rounded-3xl bg-rose-700">
        <p className="text-8xl font-black">기다리세요…</p>
        <p className="mt-6 text-4xl">미리 누르면 실격!</p>
      </Big>
    );
  }
  if (r.status === 'go') {
    return (
      <Big className="rounded-3xl bg-emerald-500 text-slate-900">
        <p className="text-[10rem] leading-none font-black">지금!</p>
      </Big>
    );
  }
  const hasWinner = r.results?.some((x) => x.rank === 1 && !x.falseStart && x.face);
  if (hasWinner && slashPlayedRound !== r.round && !reducedMotion()) {
    const finish = () => {
      slashPlayedRound = r.round;
      setPlayed(r.round);
    };
    return <SlashIntro key={r.round} rows={r.results} theme={theme} onDone={finish} />;
  }
  return (
    <WinnerRank
      rows={r.results.map((x) => ({
        rank: x.rank,
        face: x.face,
        label: x.name,
        value: x.falseStart ? '실격' : `${x.ms}ms`,
        highlight: x.rank === 1,
        dim: x.falseStart,
      }))}
    />
  );
}

// 풍선 버티기 결과 연출을 이미 보여 준 판 (반응속도 발도술과 같은 방식)
let balloonPlayedRound = null;

function BalloonBoard() {
  const b = useStore('balloon');
  const theme = useStore('avatar')?.theme;
  const [, setPlayed] = useState(balloonPlayedRound);
  if (!b) return null;
  if (b.status === 'idle') {
    return (
      <div className="flex min-h-0 flex-1 gap-5">
        <div className="flex min-h-0 w-[42%] shrink-0 flex-col">
          <RulesView path="/mini/balloon" footer={`🎈 참가 ${b.count}명`} />
        </div>
        <NpcDemo theme={theme} joined={b.players} />
      </div>
    );
  }
  const intro = b.status === 'popped' && balloonPlayedRound !== b.round && !reducedMotion();
  if (b.status === 'popped' && !intro) {
    return (
      <WinnerRank
        rows={b.results.map((x) => ({
          rank: x.rank,
          face: x.face,
          label: x.name,
          value: x.popped ? '펑! 0점' : `${x.score}점`,
          highlight: x.rank === 1,
          dim: x.popped,
        }))}
      />
    );
  }
  const finish = () => {
    balloonPlayedRound = b.round;
    setPlayed(b.round);
  };
  return <BalloonStage key={b.round} b={b} theme={theme} intro={intro} onDone={finish} />;
}

function TimingBoard() {
  const t = useStore('timing');
  const running = t?.status === 'running';
  const now = useNow(running, 50);
  if (!t) return null;
  if (t.status === 'idle') return <RulesView path="/mini/timing" footer="폰에서 [초 맞히기] 화면을 열어 주세요" />;
  if (t.status === 'ended') {
    return (
      <WinnerRank
        rows={t.results.map((x) => ({
          rank: x.rank,
          face: x.face,
          label: x.name,
          value: `${seconds(x.ms)}초 (${x.diff >= 0 ? '+' : '-'}${seconds(Math.abs(x.diff))})`,
          highlight: x.rank === 1,
        }))}
      />
    );
  }
  const elapsed = now - t.startAt;
  if (elapsed < 0) return <Waiting text={Math.ceil(-elapsed / 1000)} sub={`목표 ${t.target}초`} />;
  return (
    <Big className="gap-6">
      <p className="text-4xl text-slate-300">목표 {t.target}초</p>
      <p className="font-mono text-[10rem] leading-none font-black">{elapsed < 3000 ? seconds(elapsed) : '?.??'}</p>
      <p className="text-3xl text-slate-400">멈춘 사람 {t.count}명</p>
    </Big>
  );
}

function PollBoard() {
  const p = useStore('poll');
  if (!p) return null;
  if (p.status === 'idle') return <RulesView path="/mini/poll" footer="🗳 질문을 기다리는 중" />;
  const closed = p.status === 'closed';

  let body;
  if (p.kind === 'pick') {
    body = closed ? (
      <Bars rows={(p.picks ?? []).slice(0, 8).map((r, i, all) => ({ label: r.name, count: r.count, correct: r.count === all[0].count }))} />
    ) : (
      <Big>
        <p className="text-5xl font-black text-slate-300">👉 폰에서 한 명을 지목해 주세요</p>
      </Big>
    );
  } else if (p.kind === 'text') {
    body = closed ? (
      <Bars rows={(p.answers ?? []).slice(0, 8).map((a) => ({ label: a.text, count: a.count }))} />
    ) : (
      <Big>
        <p className="text-5xl font-black text-slate-300">✍ 폰에 답을 적어 주세요</p>
      </Big>
    );
  } else {
    body = (
      <Bars
        rows={p.options.map((o, i) => ({ label: o, count: closed ? (p.counts?.[i] ?? 0) : null, correct: closed && p.answer === i }))}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6">
      {p.question && <p className="text-center text-6xl font-black">{p.question}</p>}
      <div className="flex min-h-0 flex-1 flex-col justify-center">{body}</div>
      <p className="text-center text-3xl text-slate-400">
        {closed ? '결과 공개' : '🟢 진행 중'} · {p.total}명 참여
      </p>
    </div>
  );
}

/** 막대 결과. count가 null이면(마감 전) 보기만 보여 준다. */
function Bars({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.count ?? 0));
  return (
    <div className="flex flex-col gap-3">
      {rows.map((r, i) => (
        <div key={i} className={`relative overflow-hidden rounded-2xl ${r.correct ? 'bg-emerald-900 ring-4 ring-emerald-400' : 'bg-slate-800'}`}>
          {r.count !== null && (
            <div className={`absolute inset-y-0 left-0 ${r.correct ? 'bg-emerald-600' : 'bg-indigo-600'}`} style={{ width: `${(r.count / max) * 100}%` }} />
          )}
          <div className="relative flex items-center gap-4 px-6 py-4">
            <span className="min-w-0 flex-1 truncate text-4xl font-black">
              {r.label}
              {r.correct && ' ✅'}
            </span>
            {r.count !== null && <span className="font-mono text-4xl font-black">{r.count}표</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

const modeText = (mode, count) => (mode === 'last' ? `늦게 도착한 ${count}명 당첨` : `먼저 도착한 ${count}명 당첨`);

function DrawBoard() {
  const d = useStore('draw');
  const [hiddenRound, setHiddenRound] = useState(null); // 당첨 카드를 닫은 라운드
  if (!d) return null;
  if (d.status === 'idle') {
    const next = d.prizes.find((p) => !p.done);
    return (
      <Big className="gap-6">
        <p className="text-8xl">🎁</p>
        <p className="text-6xl font-black">곧 경품 추첨이 시작됩니다!</p>
        {next && (
          <p className="text-4xl text-amber-300">
            다음 경품: {next.name} ({next.count}명)
          </p>
        )}
        <p className="text-2xl text-slate-400">
          이름을 등록한 모든 참가자의 구슬이 떨어집니다 · {d.nextMode === 'last' ? '늦게 도착하면 당첨!' : '먼저 도착하면 당첨!'}
        </p>
      </Big>
    );
  }
  const showCard = d.winners && hiddenRound !== d.round;
  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-3">
      <p className="text-center text-4xl font-black text-amber-300">
        {d.prize}{' '}
        <span className="text-2xl text-slate-400">
          · {d.entrants.length}명 중 {modeText(d.mode, d.count)}
        </span>
      </p>
      <MarbleRace draw={d} wide interactive remoteFocus={d.camera} />
      {showCard && (
        <>
          <Confetti />
          <button
            type="button"
            className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/50"
            onClick={() => setHiddenRound(d.round)}
          >
            <div className="rounded-3xl bg-amber-400 px-16 py-10 text-center text-slate-900" style={{ animation: 'pop-in 0.7s ease-out' }}>
              <p className="text-4xl font-bold">🎉 {d.prize} 당첨 🎉</p>
              {d.winners.map((w) => (
                <p key={w.rank} className="mt-3 text-8xl font-black">
                  {d.winners.length > 1 && <span className="text-5xl">{w.rank}. </span>}
                  {w.name}
                </p>
              ))}
            </div>
            <span className="text-xl text-slate-200">화면을 탭하면 닫고 구슬을 계속 볼 수 있어요</span>
          </button>
        </>
      )}
    </div>
  );
}

const POP_MS = 7000; // 방금 고른 선물을 크게 보여 주는 시간

/** 힌트 받는 중: 힌트·목록은 숨기고 등록된 개수만 선물 상자로 보여 준다 */
function GiftCollecting({ total }) {
  const size = total <= 12 ? 'text-8xl' : total <= 30 ? 'text-6xl' : 'text-4xl';
  return (
    <Big className="gap-8">
      <p className="text-6xl font-black">🎀 선물 힌트를 받고 있어요</p>
      <p className="text-3xl text-slate-300">폰의 [선물교환식] 화면에서 내 선물의 힌트를 적어 주세요</p>
      <div className="flex max-w-5xl flex-wrap justify-center gap-3">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`${size} animate-[pop-in_0.5s_ease-out]`}>
            🎁
          </span>
        ))}
      </div>
      <p className="text-4xl font-black text-amber-300">등록된 선물 {total}개</p>
      <p className="text-2xl text-slate-400">🤫 힌트는 모두 등록한 뒤에 공개돼요</p>
      <Snow />
    </Big>
  );
}

/** 선물교환식: 선물 상자(힌트 태그)를 모두 펼쳐 두고, 누가 고르면 '7번 선물 → 김철수'를 크게 띄운다 */
function GiftBoard() {
  const g = useStore('gift');
  const avatarTheme = useStore('avatar')?.theme;
  const now = useNow(g?.status === 'pick', 500);
  const [closedAt, setClosedAt] = useState(null); // 탭해서 닫은 카드(고른 시각)
  if (!g) return null;
  if (g.listHidden) return <GiftCollecting total={g.total} />;
  if (!g.gifts.length) return <Waiting text="🎀 선물 힌트를 받고 있어요" sub="폰에서 [선물교환식] 화면을 열고 내 선물의 힌트를 적어 주세요" />;
  const latest = g.gifts.filter((x) => x.pickedAt).sort((a, b) => b.pickedAt - a.pickedAt)[0];
  const pop = g.status === 'pick' && latest && now - latest.pickedAt < POP_MS && closedAt !== latest.pickedAt;
  const n = g.gifts.length;
  const cols = n <= 6 ? 'grid-cols-3' : n <= 12 ? 'grid-cols-4' : n <= 20 ? 'grid-cols-5' : 'grid-cols-6';
  const size = n <= 8 ? 'lg' : n <= 20 ? 'md' : 'sm';
  const left = n - g.pickedCount;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-3">
      <Snow />
      <div className="flex items-center justify-center gap-4">
        <p className="text-3xl font-black text-amber-300">
          {g.status === 'collect' && `🎀 폰에서 선물 힌트를 적어 주세요 · 등록된 선물 ${n}개`}
          {g.status === 'pick' && `🎄 남은 선물 ${left}개`}
          {g.status === 'done' && '🎉 선물교환 끝! 메리 크리스마스!'}
        </p>
        {g.status === 'pick' && (
          <span className={`rounded-full px-5 py-1 text-2xl font-black ${g.pickOpen ? 'animate-pulse bg-emerald-500 text-slate-900' : 'bg-slate-700 text-slate-300'}`}>
            {g.pickOpen ? '📱 지금 폰에서 고르세요!' : '⏳ 진행자가 부르면 골라요'}
          </span>
        )}
      </div>
      <div className={`relative grid min-h-0 flex-1 auto-rows-fr gap-3 overflow-hidden ${cols}`}>
        {g.gifts.map((x) => (
          <GiftCard key={x.no} g={x} size={size} />
        ))}
      </div>
      {pop && (
        <>
          <Confetti />
          <button type="button" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-black/70" onClick={() => setClosedAt(latest.pickedAt)}>
            <div className="w-full max-w-5xl" style={{ animation: 'pop-in 0.7s ease-out' }}>
              <GiftCard g={{ ...latest, picker: null }} size="xl" />
            </div>
            <div className="flex items-end justify-center gap-6" style={{ animation: 'pop-in 0.9s ease-out' }}>
              {latest.pickerFace && <StickAvatar person={latest.pickerFace} theme={avatarTheme} pose="cheer" size={Math.min(window.innerHeight * 0.2, 170)} />}
              <p className="pb-4 text-8xl font-black text-amber-300 drop-shadow-lg">🎉 → {latest.picker}</p>
            </div>
          </button>
        </>
      )}
    </div>
  );
}

function ScoreBoard() {
  const s = useStore('score');
  if (!s) return null;
  if (s.final) {
    return (
      <div className="flex flex-1 flex-col justify-center gap-6">
        <p className="text-center text-7xl font-black text-amber-300">🏆 최종 팀 순위</p>
        <ol className="mx-auto flex w-full max-w-5xl flex-col gap-4">
          {s.final.slice(0, 6).map((t) => (
            <li
              key={t.name}
              className={`flex items-center gap-6 rounded-3xl px-8 ${t.rank === 1 ? 'bg-amber-400 py-6 text-slate-900' : 'bg-slate-800 py-4'}`}
            >
              <span className={`w-24 text-center font-black ${t.rank === 1 ? 'text-7xl' : 'text-5xl'}`}>
                {['🥇', '🥈', '🥉'][t.rank - 1] ?? `${t.rank}등`}
              </span>
              <span className={`min-w-0 flex-1 truncate font-black ${t.rank === 1 ? 'text-7xl' : 'text-5xl'}`}>{t.name}</span>
              <span className={`font-mono font-black ${t.rank === 1 ? 'text-6xl' : 'text-4xl'}`}>{t.score}점</span>
            </li>
          ))}
        </ol>
        <p className="text-center text-2xl text-slate-400">
          {s.includeMembers ? '팀 점수 + 팀원 개인 점수 합계' : '팀 점수 기준'}
        </p>
      </div>
    );
  }
  return (
    <div className="grid min-h-0 flex-1 grid-cols-2 gap-6">
      <section className="flex min-h-0 flex-col gap-3">
        <h2 className="text-3xl font-black text-slate-300">팀 순위</h2>
        <BigRank rows={s.teams.map((t) => ({ rank: t.rank, label: t.name, value: `${t.score}점` }))} limit={8} />
      </section>
      <section className="flex min-h-0 flex-col gap-3">
        <h2 className="text-3xl font-black text-slate-300">개인 순위</h2>
        <BigRank rows={s.players.map((p) => ({ rank: p.rank, face: p.face, label: p.name, value: `${p.score}점` }))} limit={8} />
      </section>
    </div>
  );
}

// 새 게임 화면을 추가하면서 보드 화면을 빠뜨리지 않도록 개발 중에 확인한다.
if (import.meta.env.DEV) {
  const missing = SCREENS.map((s) => s.path).filter((p) => p !== '/' && !BOARDS[p]);
  if (missing.length) console.warn('보드에 없는 화면:', missing);
}

import { Suspense, lazy, useEffect, useRef } from 'react';
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useStore } from './lib/socket.js';
import './lib/avatar.js'; // 얼굴 아바타 자동 재등록 (서버 재시작 대비)
import { useWakeLock } from './lib/audio.js';
import InAppBanner from './components/InAppBanner.jsx';
import MatchBanner from './components/MatchBanner.jsx';
import { DialogHost } from './components/Dialog.jsx';
import Home from './pages/Home.jsx';
import Detective from './pages/Detective.jsx';
import Guess from './pages/Guess.jsx';
import Sketch from './pages/Sketch.jsx';
import Chain from './pages/Chain.jsx';
import Bingo from './pages/Bingo.jsx';
import Buzzer from './pages/Buzzer.jsx';
import Relay from './pages/Relay.jsx';
import Mini from './pages/Mini.jsx';
import MiniTap from './pages/MiniTap.jsx';
import MiniReaction from './pages/MiniReaction.jsx';
import MiniTiming from './pages/MiniTiming.jsx';
import MiniBalloon from './pages/MiniBalloon.jsx';
import MiniPoll from './pages/MiniPoll.jsx';
import Scores from './pages/Scores.jsx';
import Draw from './pages/Draw.jsx';
import Gift from './pages/Gift.jsx';

// 진행자 화면과 공용 보드는 참가자 폰에 필요 없으므로 열 때만 따로 받는다 (참가자 첫 로딩을 가볍게).
const Admin = lazy(() => import('./pages/Admin.jsx'));
const Board = lazy(() => import('./pages/Board.jsx'));
const loading = <p className="p-4 text-slate-400">불러오는 중…</p>;

// 진행자 화면 주소. 참가자 화면 어디에도 링크하지 않으며, .env의 VITE_ADMIN_PATH로 바꿀 수 있다.
const ADMIN_PATH = import.meta.env.VITE_ADMIN_PATH || '/mc-3040';

/** 진행자가 화면을 지정하면 참가자 화면을 그곳으로 이동시킨다. (접속 직후 1회 + 지정이 바뀔 때마다) */
function useScreenSync() {
  const nav = useStore('nav');
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const handledSeq = useRef(null);

  useEffect(() => {
    if (!nav || nav.seq === handledSeq.current) return;
    handledSeq.current = nav.seq;
    if (nav.screen && pathname !== ADMIN_PATH && pathname !== '/board' && pathname !== nav.screen) navigate(nav.screen);
  }, [nav, pathname, navigate]);
}

export default function App() {
  const connected = useStore('connected');
  const { pathname } = useLocation();
  useScreenSync();
  // 진행자·보드·참가자 모든 화면에서 페이지가 열려 있는 동안 화면이 꺼지지 않게 한다.
  useWakeLock(true);

  // 공용 보드(태블릿)는 머리글 없이 화면 전체를 쓴다.
  if (pathname === '/board') {
    return (
      <Suspense fallback={loading}>
        <Board />
      </Suspense>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <InAppBanner />
      <header className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <Link to="/" className="font-bold">
          🎉 다함께 레크리에이션
        </Link>
        <span className={`text-xs ${connected ? 'text-emerald-400' : 'text-rose-400'}`}>
          ● {connected ? '연결됨' : '연결 중…'}
        </span>
      </header>
      <MatchBanner />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/detective" element={<Detective />} />
        <Route path="/guess" element={<Guess />} />
        <Route path="/sketch" element={<Sketch />} />
        <Route path="/chain" element={<Chain />} />
        <Route path="/bingo" element={<Bingo />} />
        <Route path="/buzzer" element={<Buzzer />} />
        <Route path="/relay" element={<Relay />} />
        <Route path="/mini" element={<Mini />} />
        <Route path="/mini/tap" element={<MiniTap />} />
        <Route path="/mini/reaction" element={<MiniReaction />} />
        <Route path="/mini/timing" element={<MiniTiming />} />
        <Route path="/mini/balloon" element={<MiniBalloon />} />
        <Route path="/mini/poll" element={<MiniPoll />} />
        <Route path="/draw" element={<Draw />} />
        <Route path="/gift" element={<Gift />} />
        <Route path="/scores" element={<Scores />} />
        <Route
          path={ADMIN_PATH}
          element={
            <Suspense fallback={loading}>
              <Admin />
            </Suspense>
          }
        />
        <Route path="*" element={<Home />} />
      </Routes>
      <DialogHost />
    </div>
  );
}

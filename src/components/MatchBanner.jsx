// 참가자 폰: 진행자가 참가 팀을 정했는데 내가 대상이 아니면 게임 화면 위에 안내한다.
// (서버도 대상이 아닌 사람의 참가·버저·기록을 받지 않는다)
import { useLocation } from 'react-router-dom';
import { useStore } from '../lib/socket.js';
import { MATCH_SCREENS, matchLabel } from '../lib/match.js';

export default function MatchBanner() {
  const nav = useStore('nav');
  const { pathname } = useLocation();
  if (!nav?.teams || !MATCH_SCREENS.includes(pathname)) return null;
  if (nav.eligible) {
    return <p className="bg-indigo-900/70 px-4 py-2 text-center text-sm font-bold text-indigo-100">⚔️ 이번 게임: {matchLabel(nav.teams)}</p>;
  }
  return (
    <div className="bg-amber-500 px-4 py-3 text-center text-slate-900">
      <p className="font-black">🙌 이번 게임은 {matchLabel(nav.teams)} 차례예요</p>
      <p className="text-sm font-bold">우리 팀은 이번엔 쉬어요. 큰 소리로 응원해 주세요!</p>
    </div>
  );
}

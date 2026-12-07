import { Link } from 'react-router-dom';

const MINI_GAMES = [
  { to: '/mini/tap', emoji: '👆', title: '터치 대결', desc: '제한 시간 동안 화면을 가장 많이 터치하면 승리' },
  { to: '/mini/reaction', emoji: '⚡', title: '반응속도 대결', desc: '초록색으로 바뀌는 순간 가장 빨리 터치' },
  { to: '/mini/timing', emoji: '⏱️', title: '감으로 초 맞히기', desc: '가려진 타이머를 목표 시간에 가장 가깝게 멈추기' },
  { to: '/mini/balloon', emoji: '🎈', title: '풍선 버티기', desc: '풍선이 터지기 전에 멈추고 하늘 높이 날아오르기' },
  { to: '/mini/poll', emoji: '🗳️', title: '투표 / OX 퀴즈', desc: '진행자의 질문에 폰으로 답하기' },
];

export default function Mini() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">🎮 미니게임</h1>
      {MINI_GAMES.map((g) => (
        <Link key={g.to} to={g.to} className="card flex items-center gap-4 active:bg-slate-700">
          <span className="text-4xl">{g.emoji}</span>
          <span>
            <span className="block text-lg font-bold">{g.title}</span>
            <span className="block text-sm text-slate-400">{g.desc}</span>
          </span>
        </Link>
      ))}
    </main>
  );
}

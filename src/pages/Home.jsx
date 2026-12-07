import { Link } from 'react-router-dom';
import { NameForm } from '../components/NameForm.jsx';
import AvatarCard from '../components/AvatarCard.jsx';

const GAMES = [
  { to: '/detective', emoji: '🕵️', title: '명탐정 게임: 진짜? 가짜!', desc: '나만 다른 음악·단어를 받은 가짜를 찾아라' },
  { to: '/guess', emoji: '🙈', title: '양세찬 게임', desc: '나만 모르는 내 제시어를 질문으로 맞혀라' },
  { to: '/sketch', emoji: '🎨', title: '그림 맞히기', desc: '한 명이 그리고, 나머지는 폰으로 정답 입력' },
  { to: '/chain', emoji: '🖍️', title: '그림 릴레이', desc: '팀 안에서 스케치북을 돌리며 그림 → 글 → 그림으로 전달' },
  { to: '/bingo', emoji: '🔢', title: '디지털 빙고', desc: '목표 줄 수를 먼저 채우고 외치기' },
  { to: '/buzzer', emoji: '🔔', title: '버저', desc: '가장 먼저 누른 사람이 정답 기회' },
  { to: '/relay', emoji: '🔗', title: '줄줄이 말해요', desc: '팀 버저! 1번부터 끝까지 갔다가 다시 1번까지' },
  { to: '/mini', emoji: '🎮', title: '미니게임', desc: '터치 대결, 반응속도, 초 맞히기, 풍선 버티기, 투표/OX' },
  { to: '/draw', emoji: '🎁', title: '경품 추첨', desc: '내 이름 구슬이 먼저 도착하면 당첨!' },
  { to: '/gift', emoji: '🎀', title: '선물교환식', desc: '선물 힌트를 적고, 힌트를 보고 선물 고르기' },
  { to: '/scores', emoji: '🏅', title: '점수판', desc: '팀·개인 누적 점수' },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
      <section className="card flex flex-col gap-3">
        <h2 className="font-bold">내 이름 / 팀</h2>
        <NameForm />
      </section>
      <AvatarCard />

      {GAMES.map((g) => (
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

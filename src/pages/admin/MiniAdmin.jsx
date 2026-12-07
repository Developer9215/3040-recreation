import { useState } from 'react';
import TapAdmin from './TapAdmin.jsx';
import ReactionAdmin from './ReactionAdmin.jsx';
import TimingAdmin from './TimingAdmin.jsx';
import BalloonAdmin from './BalloonAdmin.jsx';
import PollAdmin from './PollAdmin.jsx';

const MINI_GAMES = [
  { id: 'tap', label: '👆 터치 대결', Panel: TapAdmin },
  { id: 'reaction', label: '⚡ 반응속도', Panel: ReactionAdmin },
  { id: 'timing', label: '⏱️ 초 맞히기', Panel: TimingAdmin },
  { id: 'balloon', label: '🎈 풍선 버티기', Panel: BalloonAdmin },
  { id: 'poll', label: '🗳️ 투표/OX', Panel: PollAdmin },
];

export default function MiniAdmin() {
  const [game, setGame] = useState('tap');
  const { Panel } = MINI_GAMES.find((g) => g.id === game);

  return (
    <>
      <nav className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {MINI_GAMES.map((g) => (
          <button
            key={g.id}
            onClick={() => setGame(g.id)}
            className={`rounded-lg px-2 py-2 text-sm font-bold ${
              game === g.id ? 'bg-slate-200 text-slate-900' : 'bg-slate-800 text-slate-300'
            }`}
          >
            {g.label}
          </button>
        ))}
      </nav>
      <Panel />
    </>
  );
}

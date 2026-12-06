import { useStore } from '../lib/socket.js';
import { FaceHead } from './Avatar.jsx';

/** 순위표. rows: [{ rank, label, sub(이름 아래 작은 줄, 선택), value, highlight, dim, face(얼굴 아바타, 선택) }] */
export default function RankList({ rows, empty }) {
  const theme = useStore('avatar')?.theme;
  if (!rows?.length) return empty ? <p className="text-sm text-slate-400">{empty}</p> : null;
  return (
    <ol className="flex flex-col gap-1">
      {rows.map((row, i) => (
        <li
          key={i}
          className={`flex items-center gap-3 rounded-lg p-2 ${row.highlight ? 'bg-emerald-700' : 'bg-slate-700/60'}`}
        >
          <span className="w-10 shrink-0 font-black">{row.rank ? `${row.rank}등` : '-'}</span>
          {row.face && <FaceHead person={row.face} theme={theme} size={34} className={row.dim ? 'opacity-50' : ''} />}
          <span className="min-w-0 flex-1">
            <span className={`block truncate font-bold ${row.dim ? 'text-slate-500 line-through' : ''}`}>{row.label}</span>
            {row.sub && <span className="block truncate text-xs opacity-80">{row.sub}</span>}
          </span>
          <span className="font-mono text-sm">{row.value}</span>
        </li>
      ))}
    </ol>
  );
}

export function Center({ children, className = '' }) {
  return (
    <section className={`flex flex-1 flex-col items-center justify-center text-center ${className}`}>{children}</section>
  );
}

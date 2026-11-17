/** 순위표. rows: [{ rank, label, value, highlight, dim }] */
export default function RankList({ rows, empty }) {
  if (!rows?.length) return empty ? <p className="text-sm text-slate-400">{empty}</p> : null;
  return (
    <ol className="flex flex-col gap-1">
      {rows.map((row, i) => (
        <li
          key={i}
          className={`flex items-center gap-3 rounded-lg p-2 ${row.highlight ? 'bg-emerald-700' : 'bg-slate-700/60'}`}
        >
          <span className="w-10 shrink-0 font-black">{row.rank ? `${row.rank}등` : '-'}</span>
          <span className={`flex-1 truncate font-bold ${row.dim ? 'text-slate-500 line-through' : ''}`}>
            {row.label}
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

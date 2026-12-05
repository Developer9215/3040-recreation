// 선물교환식 선물 상자 카드 (참가자 폰·공용 보드 공통). 번호마다 포장지 색이 다르고, 힌트는 선물 태그에 적힌다.
// 누가 가져갔으면 상자를 흐리게 하고 가져간 사람을 보여 준다.

// [포장지 색1, 포장지 색2, 리본 색]
const PAPERS = [
  ['#dc2626', '#7f1d1d', '#facc15'],
  ['#16a34a', '#14532d', '#ef4444'],
  ['#2563eb', '#1e3a8a', '#fde68a'],
  ['#db2777', '#831843', '#fdf2f8'],
  ['#7c3aed', '#4c1d95', '#fbbf24'],
  ['#0d9488', '#134e4a', '#fda4af'],
  ['#ea580c', '#7c2d12', '#fef3c7'],
];

export const paperOf = (no) => {
  const [c1, c2, rb] = PAPERS[(no - 1) % PAPERS.length];
  return { '--c1': c1, '--c2': c2, '--rb': rb };
};

/**
 * g: { no, hint, owner, picker, mine }
 * size: 'sm' | 'md' | 'lg' | 'xl' (글자 크기, xl은 공용 보드 팝업) / onPick: 있으면 눌러서 고를 수 있는 카드 / highlight: 내가 고른 선물 등
 */
export default function GiftCard({ g, size = 'md', onPick, disabled = false, note }) {
  const text = { sm: 'text-sm', md: 'text-base', lg: 'text-2xl', xl: 'p-6 text-5xl' }[size];
  const big = size === 'lg' || size === 'xl';
  const num = { sm: 'text-lg', md: 'text-2xl', lg: 'text-4xl', xl: 'px-4 text-6xl' }[size];
  const Tag = onPick ? 'button' : 'div';
  return (
    <Tag
      type={onPick ? 'button' : undefined}
      disabled={onPick ? disabled : undefined}
      onClick={onPick}
      style={paperOf(g.no)}
      className={`gift-box flex min-h-0 flex-col items-stretch gap-2 overflow-hidden p-2 pt-1 text-left text-white ${g.picker ? 'opacity-45 grayscale-[60%]' : ''} ${onPick ? 'transition active:scale-95 disabled:opacity-50' : ''}`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className={`rounded-full bg-white/90 px-2 font-black text-slate-900 ${num}`}>{g.no}</span>
        <span className={size === 'xl' ? 'text-7xl' : big ? 'text-4xl' : 'text-2xl'}>🎀</span>
      </div>
      <div className={`gift-tag min-h-0 flex-1 overflow-hidden p-2 leading-snug break-keep ${text}`}>
        {g.hint}
        {g.mine && <span className="ml-1 text-xs font-bold text-rose-600">(내 선물)</span>}
      </div>
      {g.owner && !g.mine && <p className={`truncate px-1 font-bold drop-shadow ${big ? 'text-xl' : 'text-xs'}`}>from. {g.owner}</p>}
      {g.picker && <p className={`truncate rounded-lg bg-black/50 px-2 py-0.5 font-black text-emerald-300 ${big ? 'text-2xl' : 'text-sm'}`}>🎉 → {g.picker}</p>}
      {note}
    </Tag>
  );
}

/** 눈 내리는 배경 (클릭을 막지 않음) */
export function Snow({ count = 40 }) {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className="absolute top-0 block rounded-full bg-white"
          style={{
            left: `${(i * 37) % 100}%`,
            width: `${3 + (i % 4) * 2}px`,
            height: `${3 + (i % 4) * 2}px`,
            opacity: 0.25 + (i % 5) * 0.12,
            animation: `snow-fall ${7 + ((i * 7) % 9)}s linear ${-((i * 13) % 12)}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

// 게임이 끝났을 때 진행자에게 보여 주는 안내. 점수는 게임이 자동으로 주지 않고, 진행자가 결과를 보고 빠른 점수로 준다.
export default function ScoreHint({ show = true }) {
  if (!show) return null;
  return <p className="rounded-lg bg-slate-900 p-3 text-center text-sm text-amber-200">🏅 결과를 보고 위 ⚡ 빠른 점수에서 팀·개인에게 점수를 주세요.</p>;
}

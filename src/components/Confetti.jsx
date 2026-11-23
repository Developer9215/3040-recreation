// 당첨 축하 꽃가루. 구슬 추첨 장면(MarbleRace)과 분리해 두어 참가자 화면이 구슬 계산 코드를 받지 않게 한다.
const colorOf = (i) => `hsl(${(i * 137.508) % 360} 85% 62%)`;

export default function Confetti() {
  const pieces = Array.from({ length: 60 }, (_, i) => i);
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden">
      {pieces.map((i) => (
        <span
          key={i}
          className="absolute top-0 block h-3 w-2 rounded-sm"
          style={{
            left: `${(i * 37) % 100}%`,
            background: colorOf(i),
            animation: `confetti-fall ${2.5 + ((i * 7) % 20) / 10}s linear ${((i * 13) % 30) / 10}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

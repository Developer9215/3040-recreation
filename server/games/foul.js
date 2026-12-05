// 부정출발: 버저가 열리기 전(문제 전, 땡! 전 등)에 미리 누르면 잠시 버저를 못 누르게 한다.
// 정지 중에 또 미리 누르면 정지 시간이 처음부터 다시 시작된다(연타 방지).
// 보드·진행자 화면에 보여 줄 이름은 다음에 버저가 열릴 때까지 모아 둔다.

export const FOUL_MS = 2000;

export function createFouls(ctx) {
  const until = new Map(); // clientId -> 정지가 풀리는 시각
  let names = []; // 이번 대기 중 부정출발한 사람(중복 없음, 순서대로)

  return {
    /** 남은 정지 시간(ms). 없으면 0 */
    left(id) {
      const ms = (until.get(id) ?? 0) - Date.now();
      if (ms <= 0) until.delete(id);
      return Math.max(0, ms);
    },
    /** 부정출발 처리. 정지 시간(ms)을 돌려준다 */
    add(id) {
      until.set(id, Date.now() + FOUL_MS);
      const name = ctx.nameOf(id);
      if (!names.includes(name)) names = [...names, name].slice(-20);
      return FOUL_MS;
    },
    /** 버저가 열릴 때 보드에 보이는 명단만 비운다(정지 시간은 그대로 남는다) */
    clearNames() {
      names = [];
    },
    names: () => names,
  };
}

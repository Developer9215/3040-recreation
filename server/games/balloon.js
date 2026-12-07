// 미니게임 '풍선 버티기' (docs/specs/balloon.md): 풍선이 부풀며 점수가 오르고(1초 10점), 각자 원할 때 [멈추기]로 점수를 확보한다.
// 풍선이 언제 터질지는 아무도 모르고, 터질 때까지 멈추지 않은 사람은 0점. 점수가 높을수록 보드에서 하늘 높이 떠오른다.
// - 터지는 시각(popAt)은 터지기 전까지 어떤 화면(진행자 포함)에도 보내지 않는다. 하늘 꼭대기 높이는 범위 최대값으로 정한다.
// - 멈춘 시각은 기기에서 잰 경과 시간을 쓰되, 서버 도착 시각과 크게 다르면 서버 값을 쓴다(초 맞히기와 같은 방식).
// - 저장하지 않는다(반응속도와 같음).
import { assignRanks } from '../util.js';
import { BOOT, rankRows } from './points.js';

const COUNTDOWN_MS = 3000;
const LATE_MS = 600; // 터진 뒤 늦게 도착하는 멈추기를 기다리는 시간
const CLOCK_TOLERANCE_MS = 500;
export const RANGES = {
  short: { min: 5, max: 12 },
  normal: { min: 8, max: 20 },
  long: { min: 15, max: 30 },
};
export const scoreOf = (ms) => Math.floor(ms / 100); // 1초에 10점

export function createBalloon(ctx) {
  const state = { round: 0, status: 'idle', range: 'normal', startAt: null }; // idle | inflating | popped
  const joined = new Set(); // 참가한 clientId (참가 순서)
  const stops = new Map(); // clientId -> 멈춘 경과 ms (멈춘 순서)
  let popAt = null; // 터지기 전에는 절대 view에 넣지 않는다
  let timer = null;

  const ranking = () => {
    const list = [...joined].map((id) => {
      const ms = stops.get(id);
      return { id, name: ctx.nameOf(id), face: ctx.faceOf(id), score: ms == null ? 0 : scoreOf(ms), popped: ms == null };
    });
    const valid = list.filter((r) => !r.popped).sort((a, b) => b.score - a.score);
    return [...assignRanks(valid, (r) => r.score), ...list.filter((r) => r.popped)];
  };

  const pop = () => {
    clearTimeout(timer);
    state.status = 'popped';
    ctx.broadcast(game);
  };

  const reset = () => {
    clearTimeout(timer);
    stops.clear();
    popAt = null;
    state.status = 'idle';
    state.startAt = null;
  };

  const game = {
    name: 'balloon',

    /** 점수판 일괄 반영용 결과: 순위 배점 (끝난 뒤에만, 0점 제외) */
    result() {
      if (state.status !== 'popped' || !stops.size) return null;
      const list = ranking().map((r) => ({ rank: r.rank, kind: 'player', key: r.id, name: ctx.profileOf(r.id).name || r.name }));
      return { id: `balloon:${BOOT}:${state.round}`, title: '풍선 버티기', rows: rankRows(list, ctx.pointRule('balloon').ranks) };
    },

    onMatchChange() {
      if (state.status !== 'inflating') for (const id of joined) if (!ctx.canPlay(id)) joined.delete(id);
    },

    view(socket) {
      const { clientId } = socket.data;
      const popped = state.status === 'popped';
      const order = [...stops.keys()];
      const myMs = stops.get(clientId);
      const list = popped ? ranking() : null;
      const view = {
        ...state,
        maxScore: RANGES[state.range].max * 10,
        count: joined.size,
        left: [...joined].filter((id) => !stops.has(id)).length,
        // 참가자 (참가 순서). 멈춘 사람은 점수와 떠오른 순서(order)
        players: [...joined].map((id) => ({
          name: ctx.nameOf(id),
          face: ctx.faceOf(id),
          stopped: stops.has(id),
          score: stops.has(id) ? scoreOf(stops.get(id)) : null,
          order: stops.has(id) ? order.indexOf(id) : null,
        })),
        me: {
          joined: joined.has(clientId),
          canPlay: ctx.canPlay(clientId),
          stopped: myMs != null,
          score: myMs != null ? scoreOf(myMs) : null,
          rank: list?.find((r) => r.id === clientId)?.rank ?? null,
        },
        results: list ? list.map(({ id, ...rest }) => rest) : null,
      };
      if (popped) view.popScore = scoreOf(popAt - state.startAt);
      return view;
    },

    attach(socket) {
      const { clientId } = socket.data;

      socket.on('balloon:join', () => {
        if (state.status !== 'idle' || joined.has(clientId) || !ctx.canPlay(clientId) || !ctx.profileOf(clientId).name) return;
        joined.add(clientId);
        ctx.broadcast(game);
      });
      socket.on('balloon:leave', () => {
        if (state.status !== 'idle' || !joined.delete(clientId)) return;
        ctx.broadcast(game);
      });

      // ms: 기기에서 잰 경과 시간(보정된 서버 시계 기준)
      socket.on('balloon:stop', (ms) => {
        if (state.status !== 'inflating' || !joined.has(clientId) || stops.has(clientId) || !ctx.canPlay(clientId)) return;
        const serverMs = Date.now() - state.startAt;
        if (serverMs < 0) return;
        const trusted = Number.isFinite(ms) && ms >= 0 && Math.abs(ms - serverMs) <= CLOCK_TOLERANCE_MS;
        const value = Math.round(trusted ? ms : serverMs);
        if (value >= popAt - state.startAt) return; // 터진 뒤에 누름
        stops.set(clientId, value);
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'balloon:start', (range) => {
        if (state.status === 'inflating' || !RANGES[range]) return;
        for (const id of joined) if (!ctx.canPlay(id)) joined.delete(id);
        if (!joined.size) return;
        stops.clear();
        const { min, max } = RANGES[range];
        state.round += 1;
        state.status = 'inflating';
        state.range = range;
        state.startAt = Date.now() + COUNTDOWN_MS;
        popAt = state.startAt + Math.round((min + Math.random() * (max - min)) * 1000);
        timer = setTimeout(pop, popAt + LATE_MS - Date.now());
        ctx.broadcast(game);
      });

      // 판 취소 또는 결과 뒤 다음 판 참가 받기 (참가자는 그대로 둔다)
      ctx.onAdmin(socket, 'balloon:reset', () => {
        reset();
        ctx.broadcast(game);
      });
      // 참가자 모두 비우기
      ctx.onAdmin(socket, 'balloon:clear', () => {
        if (state.status === 'inflating') return;
        reset();
        joined.clear();
        ctx.broadcast(game);
      });
    },
  };

  return game;
}

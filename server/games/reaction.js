// 미니게임 '반응속도 대결': 화면이 초록색으로 바뀐 뒤 가장 빨리 터치한 사람이 이긴다.
// 바뀌기 전에 누르면 실격. 반응 시간은 각 기기에서 재서 보내므로(신호 수신 → 터치) 통신 지연의 영향을 받지 않는다.
import { assignRanks } from '../util.js';
import { BOOT, rankRows } from './points.js';

const MIN_WAIT_MS = 2000; // 시작 후 초록색으로 바뀌기까지의 무작위 대기 범위
const MAX_WAIT_MS = 6000;
const RESULT_MS = 5000; // 초록색으로 바뀐 뒤 기록을 받는 시간
const TOLERANCE_MS = 50;

export function createReaction(ctx) {
  const state = { round: 0, status: 'idle' }; // idle | waiting | go | ended
  const results = new Map(); // clientId -> { ms } 또는 { falseStart: true }
  let goAt = null;
  let timer = null;

  // 기록 순으로 정렬하고, 실격자는 순위 없이 뒤에 붙인다.
  const ranking = () => {
    const all = [...results].map(([id, r]) => ({ id, name: ctx.nameOf(id), face: ctx.faceOf(id), ...r }));
    const valid = all.filter((r) => !r.falseStart).sort((a, b) => a.ms - b.ms);
    return [...assignRanks(valid, (r) => r.ms), ...all.filter((r) => r.falseStart)];
  };

  const game = {
    name: 'reaction',

    /** 점수판 일괄 반영용 결과: 순위 배점 (끝난 뒤에만, 실격 제외) */
    result() {
      if (state.status !== 'ended' || !results.size) return null;
      const list = ranking().map((r) => ({ rank: r.rank, kind: 'player', key: r.id, name: ctx.profileOf(r.id).name || r.name }));
      return { id: `reaction:${BOOT}:${state.round}`, title: '반응속도', rows: rankRows(list, ctx.pointRule('reaction').ranks) };
    },

    view(socket) {
      const ended = state.status === 'ended';
      const list = ranking();
      const mine = list.find((r) => r.id === socket.data.clientId);
      const publicRow = ({ id, ...rest }) => rest;
      return {
        ...state,
        pressed: results.size,
        // 늦게 도착한 더 빠른 기록이 있을 수 있어 순위는 종료 후에만 알려 준다.
        me: mine ? { ms: mine.ms, falseStart: !!mine.falseStart, rank: ended ? (mine.rank ?? null) : null } : null,
        results: ended || socket.data.isAdmin ? list.map(publicRow) : null,
      };
    },

    attach(socket) {
      const { clientId } = socket.data;

      // ms: 기기에서 잰 반응 시간. 초록색으로 바뀌기 전에 누른 경우는 서버 상태로 판정한다.
      socket.on('reaction:press', (ms) => {
        if (results.has(clientId) || !ctx.canPlay(clientId)) return;
        if (state.status === 'waiting') {
          results.set(clientId, { falseStart: true });
        } else if (state.status === 'go') {
          // 서버 기준 경과 시간보다 짧을 수는 있어도(통신 지연) 길 수는 없다.
          const elapsed = Date.now() - goAt;
          const measured = Number.isFinite(ms) && ms > 0 ? Math.min(ms, elapsed + TOLERANCE_MS) : elapsed;
          results.set(clientId, { ms: Math.round(measured) });
        } else {
          return;
        }
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'reaction:start', () => {
        if (state.status === 'waiting' || state.status === 'go') return;
        results.clear();
        state.round += 1;
        state.status = 'waiting';
        const wait = MIN_WAIT_MS + Math.random() * (MAX_WAIT_MS - MIN_WAIT_MS);
        timer = setTimeout(() => {
          state.status = 'go';
          goAt = Date.now();
          ctx.broadcast(game);
          timer = setTimeout(() => {
            state.status = 'ended';
            ctx.broadcast(game);
          }, RESULT_MS);
        }, wait);
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'reaction:reset', () => {
        clearTimeout(timer);
        results.clear();
        state.status = 'idle';
        ctx.broadcast(game);
      });
    },
  };

  return game;
}

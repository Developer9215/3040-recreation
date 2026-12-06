// 미니게임 '감으로 초 맞히기': 타이머가 가려진 상태에서 목표 시간(예: 10초)에 가장 가깝게 멈춘 사람이 이긴다.
import { assignRanks } from '../util.js';
import { BOOT, rankRows } from './points.js';

const COUNTDOWN_MS = 3000;
const MIN_TARGET = 3;
const MAX_TARGET = 60;
const CLOCK_TOLERANCE_MS = 500; // 기기에서 잰 시간과 서버 도착 시각의 허용 차이

export function createTiming(ctx) {
  const state = { round: 0, status: 'idle', target: 10, startAt: null }; // idle | running | ended
  const records = new Map(); // clientId -> 멈춘 시각(ms, 시작 기준)
  let endTimer = null;

  // 목표와의 차이가 작은 순
  const ranking = () => {
    const targetMs = state.target * 1000;
    const list = [...records]
      .map(([id, ms]) => ({ id, name: ctx.nameOf(id), face: ctx.faceOf(id), ms, diff: ms - targetMs }))
      .sort((a, b) => Math.abs(a.diff) - Math.abs(b.diff));
    return assignRanks(list, (r) => Math.abs(r.diff));
  };

  const end = () => {
    clearTimeout(endTimer);
    state.status = 'ended';
    ctx.broadcast(game);
  };

  const game = {
    name: 'timing',

    /** 점수판 일괄 반영용 결과: 순위 배점 (끝난 뒤에만) */
    result() {
      if (state.status !== 'ended' || !records.size) return null;
      const list = ranking().map((r) => ({ rank: r.rank, kind: 'player', key: r.id, name: ctx.profileOf(r.id).name || r.name }));
      return { id: `timing:${BOOT}:${state.round}`, title: '초 맞히기', rows: rankRows(list, ctx.pointRule('timing').ranks) };
    },


    view(socket) {
      const { clientId } = socket.data;
      const ended = state.status === 'ended';
      const list = ranking();
      const mine = list.find((r) => r.id === clientId);
      const publicRow = ({ id, ...rest }) => rest;
      return {
        ...state,
        pressed: records.has(clientId),
        count: records.size,
        // 본인 기록도 결과 발표 전까지는 알려 주지 않는다.
        me: ended && mine ? publicRow(mine) : null,
        results: ended || socket.data.isAdmin ? list.map(publicRow) : null,
      };
    },

    attach(socket) {
      const { clientId } = socket.data;

      // ms: 기기에서 잰 경과 시간(보정된 서버 시계 기준). 서버 도착 시각과 크게 다르면 서버 값을 쓴다.
      socket.on('timing:press', (ms) => {
        const serverMs = Date.now() - state.startAt;
        if (state.status !== 'running' || serverMs < 0 || records.has(clientId) || !ctx.canPlay(clientId)) return;
        const trusted = Number.isFinite(ms) && Math.abs(ms - serverMs) <= CLOCK_TOLERANCE_MS;
        records.set(clientId, Math.max(0, Math.round(trusted ? ms : serverMs)));
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'timing:start', (target) => {
        if (state.status === 'running') return;
        if (!Number.isInteger(target) || target < MIN_TARGET || target > MAX_TARGET) return;
        records.clear();
        state.round += 1;
        state.status = 'running';
        state.target = target;
        state.startAt = Date.now() + COUNTDOWN_MS;
        // 진행자가 결과를 공개하지 않아도 목표 시간의 2배가 지나면 자동 종료
        endTimer = setTimeout(end, COUNTDOWN_MS + target * 2000);
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'timing:end', () => {
        if (state.status === 'running') end();
      });

      ctx.onAdmin(socket, 'timing:reset', () => {
        clearTimeout(endTimer);
        records.clear();
        state.status = 'idle';
        state.startAt = null;
        ctx.broadcast(game);
      });
    },
  };

  return game;
}

// 미니게임 '터치 대결': 진행자가 정한 시간 동안 화면을 가장 많이 터치한 사람(팀)이 이긴다.
// 터치 횟수는 각 기기에서 세어 누적값을 보내고, 서버는 시간/속도 범위를 벗어난 값을 걸러낸다.
// 여러 손가락 동시 터치는 허용한다.
import { assignRanks } from '../util.js';
import { BOOT, rankRows } from './points.js';

const COUNTDOWN_MS = 3000; // 시작 버튼 후 카운트다운
const GRACE_MS = 500; // 종료 직후 도착하는 마지막 누적값을 받아 주는 시간
const MAX_TAPS_PER_SEC = 40; // 이보다 빠른 누적값은 비정상으로 보고 잘라낸다
const MAX_DURATION = 300;
const FLUSH_MS = 250; // 진행 중 순위 전파 주기

export function createTap(ctx) {
  // status: idle | running | ended,  mode: solo(개인전) | team(팀전)
  const state = { round: 0, status: 'idle', mode: 'solo', duration: 10, startAt: null, endAt: null };
  const counts = new Map(); // clientId -> 터치 횟수 (참가자 목록 겸용)
  let endTimer = null;
  let flushTimer = null;

  // 순위표. 팀전은 팀원 평균으로 겨루고(인원 차이 보정), 팀이 없는 사람은 1인 팀으로 참가한다.
  const entries = () => {
    let list;
    if (state.mode === 'team') {
      const groups = new Map();
      for (const [id, count] of counts) {
        const { name, team } = ctx.profileOf(id);
        const key = team ? `t:${team}` : `p:${id}`;
        if (!groups.has(key)) groups.set(key, { name: team || name || '이름 없음', isTeam: !!team, ids: [], total: 0 });
        const group = groups.get(key);
        group.ids.push(id);
        group.total += count;
      }
      list = [...groups.values()].map((g) => ({
        ...g,
        face: g.isTeam ? undefined : ctx.faceOf(g.ids[0]), // 팀이 없는 사람(1인 팀)만 얼굴
        members: g.ids.length,
        value: Math.round((g.total / g.ids.length) * 10) / 10,
      }));
    } else {
      list = [...counts].map(([id, count]) => ({
        name: ctx.nameOf(id),
        face: ctx.faceOf(id),
        isTeam: false,
        ids: [id],
        total: count,
        members: 1,
        value: count,
        connected: ctx.isConnected(id),
      }));
    }
    list.sort((a, b) => b.value - a.value);
    return assignRanks(list, (e) => e.value);
  };

  const scheduleFlush = () => {
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      ctx.broadcast(game);
    }, FLUSH_MS);
  };

  const game = {
    name: 'tap',

    /** 점수판 일괄 반영용 결과: 순위 배점 (끝난 뒤에만). 팀전은 팀 점수, 팀이 없는 사람은 개인 점수 */
    result() {
      if (state.status !== 'ended' || !counts.size) return null;
      const list = entries().map((e) => ({ rank: e.rank, kind: e.isTeam ? 'team' : 'player', key: e.isTeam ? e.name : e.ids[0], name: e.name }));
      return { id: `tap:${BOOT}:${state.round}`, title: '터치 대결', rows: rankRows(list, ctx.pointRule('tap').ranks) };
    },
    onMatchChange() {
      if (state.status !== 'running') for (const id of counts.keys()) if (!ctx.canPlay(id)) counts.delete(id);
    },


    view(socket) {
      const { clientId } = socket.data;
      const list = entries();
      const mine = list.find((e) => e.ids.includes(clientId));
      const publicEntry = ({ ids, ...rest }) => rest;
      return {
        ...state,
        joined: counts.has(clientId),
        players: counts.size,
        myCount: counts.get(clientId) ?? 0,
        // 나(우리 팀)의 순위는 진행 중에도 실시간으로 알려 준다.
        myRank: state.status !== 'idle' && mine ? mine.rank : null,
        myEntry: mine ? publicEntry(mine) : null,
        // 전체 순위표는 진행 중에는 진행자만, 종료 후에는 모두에게 공개
        ranking: state.status === 'ended' || socket.data.isAdmin ? list.map(publicEntry) : null,
      };
    },

    attach(socket) {
      const { clientId } = socket.data;

      socket.on('tap:join', () => {
        if (counts.has(clientId) || !ctx.canPlay(clientId)) return;
        counts.set(clientId, 0);
        ctx.broadcast(game);
      });

      // 누적 터치 횟수 보고
      socket.on('tap:count', (n) => {
        const now = Date.now();
        if (state.status !== 'running' || now < state.startAt || now > state.endAt + GRACE_MS) return;
        if (!Number.isInteger(n) || n < 0) return;
        const elapsedSec = (Math.min(now, state.endAt) - state.startAt) / 1000;
        const value = Math.min(n, Math.ceil(elapsedSec * MAX_TAPS_PER_SEC));
        if (value <= (counts.get(clientId) ?? 0)) return;
        counts.set(clientId, value);
        scheduleFlush();
      });

      ctx.onAdmin(socket, 'tap:start', (seconds, mode) => {
        if (state.status === 'running') return;
        if (!Number.isInteger(seconds) || seconds < 1 || seconds > MAX_DURATION) return;
        for (const id of counts.keys()) {
          if (ctx.canPlay(id)) counts.set(id, 0);
          else counts.delete(id);
        }
        state.round += 1;
        state.status = 'running';
        state.mode = mode === 'team' ? 'team' : 'solo';
        state.duration = seconds;
        state.startAt = Date.now() + COUNTDOWN_MS;
        state.endAt = state.startAt + seconds * 1000;
        endTimer = setTimeout(() => {
          state.status = 'ended';
          ctx.broadcast(game);
        }, COUNTDOWN_MS + seconds * 1000 + GRACE_MS);
        ctx.broadcast(game);
      });

      // 중단 및 초기화. 참가자 목록도 비우며, 화면을 열어 둔 참가자는 자동으로 다시 참가한다.
      ctx.onAdmin(socket, 'tap:reset', () => {
        clearTimeout(endTimer);
        counts.clear();
        state.status = 'idle';
        state.startAt = null;
        state.endAt = null;
        ctx.broadcast(game);
      });
    },
  };

  return game;
}

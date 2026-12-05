// 모바일 디지털 빙고 (5x5)
import { rankRows } from './points.js';

const SIZE = 5;
const range = [...Array(SIZE).keys()];
const LINES = [
  ...range.map((r) => range.map((c) => r * SIZE + c)), // 가로
  ...range.map((c) => range.map((r) => r * SIZE + c)), // 세로
  range.map((i) => i * SIZE + i), // 대각선 ↘
  range.map((i) => i * SIZE + (SIZE - 1 - i)), // 대각선 ↙
];

const countLines = (board, called) =>
  LINES.filter((line) => line.every((i) => called.has(board[i]))).length;

const RANGES = [25, 50, 100]; // 진행자가 고를 수 있는 숫자 범위(1~max)
const isValidNumber = (n, max) => Number.isInteger(n) && n >= 1 && n <= max;
const isValidBoard = (b, max) =>
  Array.isArray(b) && b.length === 25 && b.every((n) => isValidNumber(n, max)) && new Set(b).size === 25;

export function createBingo(ctx) {
  const state = { gameId: String(Date.now()), target: 3, max: 25, called: [] };
  const boards = new Map(); // clientId -> number[25] (확정된 빙고판)
  let shouts = []; // { clientId, at } 서버 수신 시각 기준 선착순

  const newGame = () => {
    state.gameId = String(Date.now());
    state.called = [];
    boards.clear();
    shouts = [];
  };

  const game = {
    name: 'bingo',

    /** 점수판 일괄 반영용 결과: [빙고!] 외친 순서대로 순위 배점 (외친 사람이 있으면) */
    result() {
      if (!shouts.length) return null;
      const list = shouts.map((s, i) => ({ rank: i + 1, kind: 'player', key: s.clientId, name: ctx.profileOf(s.clientId).name || '이름 없음' }));
      return { id: `bingo:${state.gameId}`, title: '빙고', rows: rankRows(list, ctx.pointRule('bingo').ranks) };
    },

    // 서버 재시작 대비 저장/복구
    snapshot: () => ({ state, boards: [...boards], shouts }),
    restore(data) {
      Object.assign(state, data.state);
      boards.clear(); // 진행자 백업으로 복구할 때도 쓰이므로 기존 값을 비우고 교체한다
      for (const [id, board] of data.boards ?? []) boards.set(id, board);
      shouts = data.shouts ?? [];
      if (!RANGES.includes(state.max)) state.max = 25;
    },


    view(socket) {
      const { clientId } = socket.data;
      const called = new Set(state.called);
      const board = boards.get(clientId) ?? null;
      const myShout = shouts.findIndex((s) => s.clientId === clientId);
      const view = {
        gameId: state.gameId,
        target: state.target,
        max: state.max,
        called: state.called,
        shouts: shouts.map((s) => ({ name: ctx.nameOf(s.clientId), at: s.at })),
        myBoard: board,
        myLines: board ? countLines(board, called) : 0,
        myShoutRank: myShout === -1 ? null : myShout + 1,
      };
      if (socket.data.isAdmin) {
        view.players = [...boards].map(([id, b]) => ({
          id,
          name: ctx.nameOf(id),
          lines: countLines(b, called),
          connected: ctx.isConnected(id),
        }));
      }
      return view;
    },

    attach(socket) {
      const { clientId } = socket.data;

      // 빙고판 확정. 한 번 확정하면 게임이 끝날 때까지 바꿀 수 없다.
      socket.on('bingo:board', (board, gameId, ack) => {
        if (gameId !== state.gameId) return ack?.({ ok: false, error: '새 게임이 시작되었습니다. 다시 만들어 주세요.' });
        if (!ctx.canPlay(clientId)) return ack?.({ ok: false, error: '이번 게임 참가 팀이 아닙니다. 응원해 주세요!' });
        if (!isValidBoard(board, state.max)) return ack?.({ ok: false, error: '빙고판이 올바르지 않습니다.' });
        if (!boards.has(clientId)) boards.set(clientId, board);
        ack?.({ ok: true });
        ctx.broadcast(game);
      });

      socket.on('bingo:shout', (ack) => {
        const board = boards.get(clientId);
        if (!board || shouts.some((s) => s.clientId === clientId) || !ctx.canPlay(clientId)) return ack?.({ ok: false });
        if (countLines(board, new Set(state.called)) < state.target) return ack?.({ ok: false });
        shouts.push({ clientId, at: Date.now() });
        ack?.({ ok: true });
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'bingo:setTarget', (target) => {
        if (!Number.isInteger(target) || target < 1 || target > LINES.length) return;
        state.target = target;
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'bingo:toggle', (n) => {
        if (!isValidNumber(n, state.max)) return;
        state.called = state.called.includes(n)
          ? state.called.filter((x) => x !== n)
          : [...state.called, n];
        ctx.broadcast(game);
      });

      // 특정 참가자만 초기화: 빙고판과 외침 기록을 지워 새로 만들 수 있게 한다.
      ctx.onAdmin(socket, 'bingo:resetPlayer', (id) => {
        if (!boards.delete(id)) return;
        shouts = shouts.filter((s) => s.clientId !== id);
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'bingo:newGame', () => {
        newGame();
        ctx.broadcast(game);
      });

      // 숫자 범위 변경. 기존 빙고판이 범위를 벗어날 수 있으므로 새 게임으로 시작한다.
      ctx.onAdmin(socket, 'bingo:setMax', (max) => {
        if (!RANGES.includes(max) || max === state.max) return;
        state.max = max;
        newGame();
        ctx.broadcast(game);
      });
    },
  };

  return game;
}

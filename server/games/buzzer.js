// 스마트폰 버저: 서버 도착 순서로 선착순을 판정하고 1등에게만 효과음 신호를 보낸다.
// 버저가 열리기 전에 미리 누르면 부정출발로 2초 동안 누를 수 없다(foul.js).
import { createFouls } from './foul.js';

const WINDOW_MS = 2000; // 최초 입력 후 기록을 받는 시간

export function createBuzzer(ctx) {
  const state = { round: 0, status: 'locked' }; // locked | ready | closed
  let presses = []; // { clientId, at }
  let timer = null;
  const fouls = createFouls(ctx);

  const game = {
    name: 'buzzer',

    view(socket) {
      const firstAt = presses[0]?.at;
      const list = presses.map((p, i) => ({
        rank: i + 1,
        name: ctx.nameOf(p.clientId),
        diffMs: p.at - firstAt,
      }));
      const mine = presses.findIndex((p) => p.clientId === socket.data.clientId);
      return {
        round: state.round,
        status: state.status,
        presses: list,
        me: mine === -1 ? null : list[mine],
        fouls: fouls.names(),
      };
    },

    attach(socket) {
      const { clientId } = socket.data;

      socket.on('buzzer:press', () => {
        if (!ctx.canPlay(clientId) || socket.data.isBoard) return;
        if (presses.some((p) => p.clientId === clientId)) return;
        // 열리기 전(잠금·라운드 종료)에 누르면 부정출발
        if (state.status !== 'ready') {
          socket.emit('buzzer:foul', fouls.add(clientId));
          return ctx.broadcast(game);
        }
        const left = fouls.left(clientId);
        if (left) return socket.emit('buzzer:foul', left);
        presses.push({ clientId, at: Date.now() });
        if (presses.length === 1) {
          ctx.toClient(clientId).emit('buzzer:win', state.round);
          timer = setTimeout(() => {
            state.status = 'closed';
            ctx.broadcast(game);
          }, WINDOW_MS);
        }
        ctx.broadcast(game);
      });

      const reset = (status) => {
        clearTimeout(timer);
        presses = [];
        state.status = status;
        ctx.broadcast(game);
      };

      ctx.onAdmin(socket, 'buzzer:open', () => {
        state.round += 1;
        fouls.clearNames();
        reset('ready');
      });

      ctx.onAdmin(socket, 'buzzer:reset', () => reset('locked'));
    },
  };

  return game;
}

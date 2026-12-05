// 스마트폰 버저: 서버 도착 순서로 선착순을 판정하고 1등에게만 효과음 신호를 보낸다.
// 버저가 열리기 전에 미리 누르면 부정출발로 2초 동안 누를 수 없다(foul.js).
// 스피드 퀴즈: 진행자가 문제 파일(content/speed-quiz.txt)에서 문제를 고르면 보드·폰에 문제가 나오고 버저가 바로 열린다.
// 정답은 진행자에게만 보내고, 진행자가 [정답 공개]를 누르면 모두에게 보낸다. 진행한 문제 표시는 저장한다.
import { loadQuestions } from '../content.js';
import { createFouls } from './foul.js';

const WINDOW_MS = 2000; // 최초 입력 후 기록을 받는 시간
const MAX_TEXT = 120;
const clean = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, MAX_TEXT) : '');

export function createBuzzer(ctx, { quizFile } = {}) {
  const state = { round: 0, status: 'locked' }; // locked | ready | closed
  let presses = []; // { clientId, at }
  let timer = null;
  const fouls = createFouls(ctx);
  let question = null; // { id, corner, text, answer } 스피드 퀴즈 문제 (없으면 그냥 버저)
  let revealed = false; // 정답 공개 여부
  const played = new Set(); // 진행한 문제 id

  const game = {
    name: 'buzzer',

    snapshot: () => ({ played: [...played] }),
    restore(data) {
      played.clear();
      for (const id of data.played ?? []) played.add(id);
    },

    view(socket) {
      const { clientId, isAdmin } = socket.data;
      const firstAt = presses[0]?.at;
      const list = presses.map((p, i) => ({
        rank: i + 1,
        name: ctx.nameOf(p.clientId),
        diffMs: p.at - firstAt,
      }));
      const mine = presses.findIndex((p) => p.clientId === clientId);
      const view = {
        round: state.round,
        status: state.status,
        presses: list,
        me: mine === -1 ? null : list[mine],
        fouls: fouls.names(),
        question: question && { corner: question.corner, text: question.text, answer: revealed ? question.answer : null },
        revealed,
      };
      if (isAdmin) {
        view.question = question;
        view.questions = quizFile ? loadQuestions(quizFile).map((q) => ({ ...q, played: played.has(q.id) })) : [];
      }
      return view;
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
      const open = () => {
        state.round += 1;
        fouls.clearNames();
        reset('ready');
      };

      // 버저 열기 (문제는 그대로. 1등이 틀렸을 때 다시 열 때도 쓴다)
      ctx.onAdmin(socket, 'buzzer:open', open);

      // 잠금 / 리셋 (문제도 내린다)
      ctx.onAdmin(socket, 'buzzer:reset', () => {
        question = null;
        revealed = false;
        reset('locked');
      });

      // 스피드 퀴즈 문제 내기 → 문제를 보여 주고 바로 버저를 연다. input: { id } 또는 { text }
      ctx.onAdmin(socket, 'buzzer:ask', (input, ack) => {
        let q = null;
        if (input?.id && quizFile) q = loadQuestions(quizFile).find((x) => x.id === input.id) ?? null;
        else if (clean(input?.text)) q = { id: null, corner: '직접 입력', text: clean(input.text), answer: '' };
        if (!q) return ack?.({ ok: false, error: '문제를 찾을 수 없습니다. 문제 파일이 바뀌었다면 목록을 다시 확인해 주세요.' });
        if (q.id) played.add(q.id);
        question = q;
        revealed = false;
        ack?.({ ok: true });
        open();
      });

      ctx.onAdmin(socket, 'buzzer:reveal', (on) => {
        if (!question) return;
        revealed = !!on;
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'buzzer:clearPlayed', () => {
        played.clear();
        ctx.broadcast(game);
      });
    },
  };

  return game;
}

// 줄줄이 말해요 (팀 대항): 문제가 나오면 버저를 가장 먼저 누른 팀이 도전한다.
// 팀원이 n명이면 1 → … → n → … → 1 순서로 2n−1번 이어 말하면 성공. 진행자가 한 사람씩 [정답]을 누른다.
// 중간에 진행자가 [땡!]을 누르면 버저가 다시 열리고, 가장 먼저 누른 팀(방금 틀린 팀도 가능)이 자기 팀 1번부터 다시 도전한다.
// 성공한 팀이 나오거나 진행자가 [이 문제 끝내기]를 누르면 끝난다. 점수는 진행자가 확인하고 점수판에 준다.
import { loadQuestions } from '../content.js';

const MAX_TEXT = 120;
const MAX_LENGTH = 41; // 20명 팀
const clean = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, MAX_TEXT) : '');

/** n명 팀의 말하는 순서: [1, 2, …, n, …, 2, 1] */
export function relayOrder(n) {
  const up = Array.from({ length: Math.max(1, n) }, (_, i) => i + 1);
  return [...up, ...up.slice(0, -1).reverse()];
}

export function createRelay(ctx, { quizFile }) {
  // status: idle(문제 대기) | open(버저 열림) | relay(한 팀 도전 중) | done(이 문제 끝)
  const state = { round: 0, status: 'idle', question: null };
  let lastFail = null; // 방금 땡! 받은 팀 이름 (안내 표시용)
  let current = null; // { team, presser, size, step }
  let winner = null; // 성공한 팀 이름
  let awarded = null; // 점수판에 준 점수 (null이면 아직)
  const played = new Set(); // 진행한 문제 id

  // 지금 접속해 있는 팀별 인원
  const teamSizes = () => {
    const sizes = new Map();
    for (const [id, { name, team }] of ctx.profiles) {
      if (name && team && ctx.isConnected(id)) sizes.set(team, (sizes.get(team) ?? 0) + 1);
    }
    return sizes;
  };

  const game = {
    name: 'relay',

    snapshot: () => ({ played: [...played] }),
    restore(data) {
      played.clear();
      for (const id of data.played ?? []) played.add(id);
    },

    view(socket) {
      const { clientId, isAdmin } = socket.data;
      const myTeam = ctx.profileOf(clientId).team;
      const sizes = teamSizes();
      const view = {
        round: state.round,
        status: state.status,
        question: state.question && { text: state.question.text, corner: state.question.corner },
        lastFail,
        current: current && {
          team: current.team,
          presser: ctx.profileOf(current.presser).name || '',
          order: relayOrder(current.size),
          step: current.step,
        },
        winner,
        awarded,
        teams: [...sizes].map(([name, size]) => ({ name, size })).sort((a, b) => a.name.localeCompare(b.name, 'ko')),
        myTeam,
        canPress: state.status === 'open' && !!myTeam,
      };
      if (isAdmin) {
        view.question = state.question;
        view.questions = loadQuestions(quizFile).map((q) => ({ ...q, played: played.has(q.id) }));
      }
      return view;
    },

    attach(socket) {
      const { clientId } = socket.data;

      // 버저: 팀이 있는 참가자가 가장 먼저 누르면 그 팀이 도전 (방금 땡! 받은 팀도 다시 누를 수 있음)
      socket.on('relay:press', () => {
        const team = ctx.profileOf(clientId).team;
        if (state.status !== 'open' || socket.data.isBoard || !team) return;
        current = { team, presser: clientId, size: teamSizes().get(team) ?? 1, step: 0 };
        lastFail = null;
        state.status = 'relay';
        socket.emit('relay:win', state.round);
        ctx.broadcast(game);
      });

      // 문제 내기. input: { id } (문제 파일) 또는 { text } (직접 입력)
      ctx.onAdmin(socket, 'relay:ask', (input, ack) => {
        let question = null;
        if (input?.id) question = loadQuestions(quizFile).find((q) => q.id === input.id) ?? null;
        else if (clean(input?.text)) question = { id: null, corner: '직접 입력', text: clean(input.text), answer: '' };
        if (!question) return ack?.({ ok: false, error: '문제를 찾을 수 없습니다. 문제 파일이 바뀌었다면 목록을 다시 확인해 주세요.' });
        if (teamSizes().size < 2) return ack?.({ ok: false, error: '팀이 2개 이상 접속해 있어야 합니다. 점수판에서 참가자 팀을 정해 주세요.' });
        if (question.id) played.add(question.id);
        Object.assign(state, { round: state.round + 1, status: 'open', question });
        lastFail = null;
        current = null;
        winner = null;
        awarded = null;
        ack?.({ ok: true });
        ctx.broadcast(game);
      });

      // 지금 사람 정답 → 다음 사람. 마지막 사람까지 맞히면 성공
      ctx.onAdmin(socket, 'relay:ok', () => {
        if (state.status !== 'relay') return;
        current.step += 1;
        if (current.step >= relayOrder(current.size).length) {
          winner = current.team;
          state.status = 'done';
        }
        ctx.broadcast(game);
      });

      // 잘못 누른 [정답] 되돌리기. 점수를 이미 줬으면 성공은 되돌리지 않는다(점수판과 어긋나지 않게).
      ctx.onAdmin(socket, 'relay:back', () => {
        if (state.status === 'relay' && current.step > 0) current.step -= 1;
        else if (state.status === 'done' && winner && awarded === null) {
          winner = null;
          state.status = 'relay';
          current.step -= 1;
        } else return;
        ctx.broadcast(game);
      });

      // 땡! → 버저를 다시 연다. 어느 팀이든(방금 틀린 팀 포함) 먼저 누르면 1번부터 다시 도전
      ctx.onAdmin(socket, 'relay:fail', () => {
        if (state.status !== 'relay') return;
        lastFail = current.team;
        current = null;
        state.status = 'open';
        ctx.broadcast(game);
      });

      // 팀 인원 보정 (자리에 없는 사람이 있거나 접속하지 않은 사람이 함께하는 경우)
      ctx.onAdmin(socket, 'relay:size', (delta) => {
        if (state.status !== 'relay' || ![1, -1].includes(delta)) return;
        const size = current.size + delta;
        if (size < 1 || relayOrder(size).length > MAX_LENGTH) return;
        current.size = size;
        current.step = Math.min(current.step, relayOrder(size).length - 1);
        ctx.broadcast(game);
      });

      // 버저를 누른 팀 취소 (실수로 누른 경우) → 다시 버저 열기
      ctx.onAdmin(socket, 'relay:reopen', () => {
        if (state.status !== 'relay') return;
        current = null;
        state.status = 'open';
        ctx.broadcast(game);
      });

      // 이 문제 끝내기 (성공 팀 없이)
      ctx.onAdmin(socket, 'relay:close', () => {
        if (state.status !== 'open' && state.status !== 'relay') return;
        current = null;
        state.status = 'done';
        ctx.broadcast(game);
      });

      // 점수판에 점수를 줬다는 표시 (점수 추가는 진행자 화면이 score:add로 보낸다)
      ctx.onAdmin(socket, 'relay:awarded', (points) => {
        if (state.status !== 'done' || !winner || awarded !== null || !Number.isInteger(points)) return;
        awarded = points;
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'relay:reset', () => {
        Object.assign(state, { status: 'idle', question: null });
        lastFail = null;
        current = null;
        winner = null;
        awarded = null;
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'relay:clearPlayed', () => {
        played.clear();
        ctx.broadcast(game);
      });
    },
  };

  return game;
}

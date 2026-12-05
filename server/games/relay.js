// 줄줄이 말해요 (팀 대항): 문제가 나오면 팀 대표가 버저를 누르고, 가장 먼저 누른 팀이 도전한다.
// 팀원이 n명이면 1 → … → n → … → 1 순서로 이어 말하면 성공. 현장에서 육성으로 하므로 순서 진행은 화면에 표시하지 않고,
// 진행자가 듣고 [성공] 또는 [땡!]만 누른다.
// [땡!]을 누르면 버저가 다시 열리고, 가장 먼저 누른 팀(방금 틀린 팀도 가능)이 처음부터 다시 도전한다.
// 성공한 팀이 나오거나 진행자가 [이 문제 끝내기]를 누르면 끝난다. 점수는 진행자가 빠른 점수로 점수판에 준다.
import { loadQuestions } from '../content.js';
import { createFouls } from './foul.js';
import { BOOT } from './points.js';

const MAX_TEXT = 120;
const DOUBLE_TAP_MS = 1000;
const clean = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, MAX_TEXT) : '');

export function createRelay(ctx, { quizFile }) {
  // status: idle(문제 대기) | open(버저 열림) | relay(한 팀 도전 중) | done(이 문제 끝)
  const state = { round: 0, status: 'idle', question: null };
  let lastFail = null; // 방금 땡! 받은 팀 이름 (안내 표시용)
  let current = null; // { team, presser }
  let winner = null; // 성공한 팀 이름
  const played = new Set(); // 진행한 문제 id
  const fouls = createFouls(ctx); // 버저가 열리기 전(문제 전, 땡! 전)에 미리 누르면 2초 정지

  // 지금 접속해 있는 팀별 인원
  const teamSizes = () => {
    const sizes = new Map();
    for (const [id, { name, team }] of ctx.profiles) {
      if (name && team && ctx.isConnected(id) && ctx.canPlay(id)) sizes.set(team, (sizes.get(team) ?? 0) + 1);
    }
    return sizes;
  };

  const game = {
    name: 'relay',

    /** 점수판 일괄 반영용 결과: 이번 문제에 성공한 팀 */
    result() {
      if (state.status !== 'done' || !winner) return null;
      const win = ctx.pointRule('relay').win;
      return {
        id: `relay:${BOOT}:${state.round}`,
        title: '줄줄이 말해요',
        rows: [{ kind: 'team', key: winner, name: winner, parts: [{ label: '성공', count: 1, points: win }], total: win }],
      };
    },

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
        },
        winner,
        fouls: fouls.names(),
        teams: [...sizes].map(([name, size]) => ({ name, size })).sort((a, b) => a.name.localeCompare(b.name, 'ko')),
        myTeam,
        canPress: state.status === 'open' && !!myTeam && ctx.canPlay(clientId),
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
        if (socket.data.isBoard || !team || !ctx.canPlay(clientId)) return;
        // 버저를 가져온 사람이 손을 떼며 한 번 더 눌린 것은 봐준다
        if (state.status === 'relay' && current?.presser === clientId && Date.now() - current.at < DOUBLE_TAP_MS) return;
        if (state.status !== 'open') {
          socket.emit('relay:foul', fouls.add(clientId));
          return ctx.broadcast(game);
        }
        const left = fouls.left(clientId);
        if (left) return socket.emit('relay:foul', left);
        current = { team, presser: clientId, at: Date.now() };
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
        if (teamSizes().size < 2) return ack?.({ ok: false, error: '참가 팀이 2개 이상 접속해 있어야 합니다. 점수판에서 참가자 팀을 정하거나, 위의 [참가 팀]을 확인해 주세요.' });
        if (question.id) played.add(question.id);
        Object.assign(state, { round: state.round + 1, status: 'open', question });
        lastFail = null;
        current = null;
        winner = null;
        fouls.clearNames();
        ack?.({ ok: true });
        ctx.broadcast(game);
      });

      // 성공 → 이 문제 끝
      ctx.onAdmin(socket, 'relay:ok', () => {
        if (state.status !== 'relay') return;
        winner = current.team;
        state.status = 'done';
        ctx.broadcast(game);
      });

      // 잘못 누른 [성공] 되돌리기 (점수를 이미 줬다면 진행자가 점수 기록에서 되돌린다)
      ctx.onAdmin(socket, 'relay:back', () => {
        if (state.status !== 'done' || !winner || !current) return;
        // 이 성공으로 점수판에 일괄 반영했다면 함께 되돌린다
        if (ctx.resultApplied('relay', game.result())) ctx.undoResult('relay');
        winner = null;
        state.status = 'relay';
        ctx.broadcast(game);
      });

      // 땡! → 버저를 다시 연다. 어느 팀이든(방금 틀린 팀 포함) 먼저 누르면 1번부터 다시 도전
      ctx.onAdmin(socket, 'relay:fail', () => {
        if (state.status !== 'relay') return;
        lastFail = current.team;
        current = null;
        fouls.clearNames();
        state.status = 'open';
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

      ctx.onAdmin(socket, 'relay:reset', () => {
        Object.assign(state, { status: 'idle', question: null });
        lastFail = null;
        current = null;
        winner = null;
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

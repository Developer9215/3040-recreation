// 화면 일괄 전환: 진행자가 고른 게임 화면으로 모든 참가자의 폰을 이동시킨다.
// 나중에 접속하거나 새로고침한 참가자도 현재 지정된 화면으로 이동한다.

// src/lib/screens.js의 목록과 일치해야 한다.
const SCREENS = [
  '/',
  '/detective',
  '/guess',
  '/sketch',
  '/chain',
  '/bingo',
  '/buzzer',
  '/relay',
  '/mini/tap',
  '/mini/reaction',
  '/mini/timing',
  '/mini/balloon',
  '/mini/poll',
  '/draw',
  '/gift',
  '/scores',
];

export function createNav(ctx) {
  // screen이 null이면 참가자가 자유롭게 이동.
  // board: 공용 보드에 띄울 화면. null이면 참가자 화면을 따라간다(참가자도 지정이 없으면 QR 대기 화면).
  // rules: 공용 보드에 지금 화면의 규칙 설명을 크게 띄울지. 화면을 바꾸면 자동으로 닫는다.
  const state = { screen: null, seq: 0, board: null, rules: false };
  const MAX_TEAMS = 20;

  const game = {
    name: 'nav',
    // teams: 참가 팀(null이면 모두), eligible: 이 기기가 지금 게임 참가 대상인지
    view: (socket) => ({ ...state, teams: ctx.matchTeams, eligible: ctx.canPlay(socket.data.clientId) }),
    attach(socket) {
      ctx.onAdmin(socket, 'nav:go', (screen) => {
        if (screen !== null && !SCREENS.includes(screen)) return;
        if (screen !== state.screen) state.rules = false;
        state.screen = screen;
        state.seq += 1; // 같은 화면을 다시 보내도 참가자를 다시 불러 모을 수 있게 한다.
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'nav:board', (screen) => {
        if (screen !== null && !SCREENS.includes(screen)) return;
        if (screen !== state.board) state.rules = false;
        state.board = screen;
        ctx.broadcast(game);
      });

      // 참가 팀 정하기. teams: 팀 이름 배열(비우거나 null이면 모두 참가)
      ctx.onAdmin(socket, 'nav:teams', (teams) => {
        if (teams !== null && !Array.isArray(teams)) return;
        const list = [...new Set((teams ?? []).filter((t) => typeof t === 'string' && t && t.length <= 20))].slice(0, MAX_TEAMS);
        ctx.matchTeams = list.length ? list : null;
        ctx.matchChanged();
      });

      ctx.onAdmin(socket, 'nav:rules', (on) => {
        state.rules = on === true;
        ctx.broadcast(game);
      });
    },
  };

  return game;
}

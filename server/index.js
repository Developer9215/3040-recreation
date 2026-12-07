import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { createSaver, loadData } from './util.js';
import { createDetective } from './games/detective.js';
import { createGuess } from './games/guess.js';
import { createSketch } from './games/sketch.js';
import { createChain } from './games/chain.js';
import { createDraw } from './games/draw.js';
import { createGift } from './games/gift.js';
import { createBingo } from './games/bingo.js';
import { createBuzzer } from './games/buzzer.js';
import { createRelay } from './games/relay.js';
import { createTap } from './games/tap.js';
import { createReaction } from './games/reaction.js';
import { createTiming } from './games/timing.js';
import { createBalloon } from './games/balloon.js';
import { createPoll } from './games/poll.js';
import { createScore } from './games/score.js';
import { createPoints } from './games/points.js';
import { createNav } from './games/nav.js';
import { createAvatar } from './games/avatar.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = process.env.PORT || 3001;
// PIN을 지정하지 않으면 실행할 때마다 임의의 6자리 PIN을 만들어 서버 로그에만 출력한다.
const ADMIN_PIN = process.env.ADMIN_PIN || String(randomInt(100000, 1000000));
const MAX_PIN_FAILS = 5; // 연결 1회당 허용하는 PIN 오류 횟수
// 서버가 재시작되어도 참가자 정보·점수·빙고가 유지되도록 파일에 저장한다.
const DATA_FILE = process.env.DATA_FILE || path.join(root, 'data', 'state.json');
// 음원 폴더. 빌드 없이 파일을 넣고 바로 쓸 수 있도록 public/sounds를 직접 제공한다.
const SOUNDS_DIR = path.join(root, 'public', 'sounds');
// 미리 적어 두는 진행 자료(그림 제시어, 문제 등). 정답이 노출되지 않도록 public 밖에 두고 서버만 읽는다.
const CONTENT_DIR = path.join(root, 'content');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

const saved = loadData(DATA_FILE);

// clientId(브라우저별 고정 ID) -> { name, team }. 새로고침/재접속해도 같은 참가자로 인식한다.
const profiles = new Map(saved?.profiles ?? []);
const clean = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, 20) : '');

const ctx = {
  io,
  profiles,
  profileOf: (clientId) => profiles.get(clientId) ?? { name: '', team: '' },
  setProfile: (clientId, p) => profiles.set(clientId, { name: clean(p?.name), team: clean(p?.team) }),
  // 화면 표시용 이름: "이름 (팀)"
  nameOf: (clientId) => {
    const { name, team } = ctx.profileOf(clientId);
    if (!name) return '이름 없음';
    return team ? `${name} (${team})` : name;
  },
  // 결과 화면에 붙이는 얼굴 정보 (avatar.js). clientId는 들어 있지 않다.
  faceOf: (clientId) => ctx.gameByName('avatar')?.face(clientId) ?? { name: ctx.profileOf(clientId).name, team: ctx.profileOf(clientId).team },
  isConnected: (clientId) => io.sockets.adapter.rooms.has(`client:${clientId}`),
  // 참가 팀 제한: 진행자가 고른 팀(nav.js가 관리)만 게임에 참가한다. null이면 모두 참가.
  // 팀이 많을 때 2팀씩 나눠 진행하는 등에 쓴다. 투표·경품 추첨·점수판에는 적용하지 않는다.
  matchTeams: null,
  canPlay: (clientId) => !ctx.matchTeams || ctx.matchTeams.includes(ctx.profileOf(clientId).team),
  // 참가 팀이 바뀌면 대기 중인 참가 신청에서 대상이 아닌 사람을 빼고 모두에게 알린다.
  matchChanged: () => {
    games.forEach((game) => game.onMatchChange?.());
    ctx.broadcastAll();
  },
  toClient: (clientId) => io.to(`client:${clientId}`),
  // 관리자 전용 이벤트 등록
  onAdmin: (socket, event, handler) =>
    socket.on(event, (...args) => {
      if (socket.data.isAdmin) handler(...args);
    }),
  // 소켓마다 볼 수 있는 정보가 달라(가짜 번호, 내 빙고판 등) 개별 뷰를 만들어 보낸다.
  broadcast: (game) => {
    for (const socket of io.sockets.sockets.values()) {
      socket.emit(`${game.name}:state`, viewFor(game, socket));
    }
    save();
  },
  broadcastAll: () => games.forEach(ctx.broadcast),
  gameByName: (name) => games.find((g) => g.name === name),
};

/** 소켓별 화면 상태. 진행자에게는 점수판 일괄 반영용 결과(result)와 반영 여부를 붙인다 (points.js) */
function viewFor(game, socket) {
  const view = game.view(socket);
  if (socket.data.isAdmin && game.result && view && typeof view === 'object') {
    const result = game.result();
    view.result = result;
    view.resultApplied = ctx.resultApplied(game.name, result);
  }
  return view;
}

const games = [
  createDetective(ctx, { tracksDir: path.join(SOUNDS_DIR, 'tracks') }),
  createGuess(ctx),
  createSketch(ctx, { wordsFile: path.join(CONTENT_DIR, 'sketch-words.txt') }),
  createChain(ctx, { wordsFile: path.join(CONTENT_DIR, 'sketch-words.txt') }),
  createBingo(ctx),
  createBuzzer(ctx, { quizFile: path.join(CONTENT_DIR, 'speed-quiz.txt') }),
  createRelay(ctx, { quizFile: path.join(CONTENT_DIR, 'quiz.txt') }),
  createTap(ctx),
  createReaction(ctx),
  createTiming(ctx),
  createBalloon(ctx),
  createPoll(ctx),
  createDraw(ctx),
  createGift(ctx),
  createPoints(ctx),
  createScore(ctx),
  createNav(ctx),
  createAvatar(ctx),
];

// snapshot/restore를 구현한 게임(빙고, 점수판, 투표 질문 목록)만 파일에 저장된다.
for (const game of games) {
  const data = saved?.games?.[game.name];
  if (data && game.restore) game.restore(data);
}
const snapshotAll = () => ({
  profiles: [...profiles],
  games: Object.fromEntries(games.filter((g) => g.snapshot).map((g) => [g.name, g.snapshot()])),
});
const save = createSaver(DATA_FILE, snapshotAll);

// 진행자 폰 자동 백업용. 무료 호스팅은 재시작되면 저장 파일까지 사라지므로,
// 진행자 화면이 상태를 주기적으로 받아 기기에 보관했다가 서버가 비어 있으면 복구한다.
// BOOT_ID: 서버가 다시 켜졌는지 구분하는 값, startedEmpty: 저장 파일 없이 빈 상태로 켜졌는지
const BOOT_ID = `${Date.now().toString(36)}${randomInt(1e9).toString(36)}`;
let startedEmpty = !saved;

/** 백업 데이터로 전체 교체. 형식이 이상하면 아무것도 바꾸지 않는다. */
function restoreAll(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.profiles) || !data.games || typeof data.games !== 'object') return false;
  const entries = data.profiles.filter((e) => Array.isArray(e) && typeof e[0] === 'string' && e[0] && e[0].length <= 64 && e[1] && typeof e[1] === 'object');
  profiles.clear();
  for (const [id, p] of entries) ctx.setProfile(id, p);
  for (const game of games) {
    const part = data.games[game.name];
    if (part && typeof part === 'object' && game.restore) game.restore(part);
  }
  startedEmpty = false;
  return true;
}

/**
 * 이벤트 처리 중 예외가 나도 서버 전체가 꺼지지 않게 한다.
 * (예: 응답 콜백 자리에 함수가 아닌 값이 오면 ack?.()가 예외를 던진다)
 * 소켓 하나의 잘못된 메시지로 모든 참가자의 진행 상태가 날아가는 것을 막는다.
 * 로그에는 이벤트 이름과 오류 메시지만 남기고 보낸 값(참가자 입력)은 남기지 않는다.
 */
function guardHandlers(socket) {
  const on = socket.on.bind(socket);
  socket.on = (event, handler) =>
    on(event, (...args) => {
      try {
        return handler(...args);
      } catch (err) {
        console.error(`[${event}] 처리 중 오류:`, err.message);
        // 응답을 기다리는 화면이 멈추지 않게 오류로 답한다. (이미 답했다면 socket.io가 무시)
        const ack = args.at(-1);
        if (typeof ack === 'function') ack({ ok: false, error: '서버에서 처리하지 못했습니다. 다시 시도해 주세요.' });
      }
    });
}

io.on('connection', (socket) => {
  const { clientId, name, team, board } = socket.handshake.auth ?? {};
  if (typeof clientId !== 'string' || !clientId || clientId.length > 64) {
    socket.disconnect(true);
    return;
  }
  guardHandlers(socket);
  socket.data.clientId = clientId;
  socket.data.isAdmin = false;
  // 앞에 세워 두는 공용 보드(태블릿). 참가자로 등록하지 않고 모두가 봐도 되는 정보만 받는다.
  socket.data.isBoard = board === true;
  socket.join(`client:${clientId}`);

  // 서버에 이미 정보가 있으면 서버 값이 우선 (진행자가 팀을 고쳐 준 경우 등)
  if (profiles.get(clientId)?.name) socket.emit('profile:set', profiles.get(clientId));
  else if (clean(name) && !socket.data.isBoard) ctx.setProfile(clientId, { name, team });

  // 클라이언트 시계 보정용 (동시 재생 시각 계산)
  socket.on('time:ping', (ack) => ack?.(Date.now()));

  socket.on('player:profile', (profile) => {
    ctx.setProfile(clientId, profile);
    ctx.broadcastAll();
  });

  socket.on('admin:join', (pin, ack) => {
    const ok = pin === ADMIN_PIN;
    socket.data.isAdmin = ok;
    ack?.(ok ? { ok, bootId: BOOT_ID, startedEmpty } : { ok });
    // 빈 값은 화면 진입 시 자동 확인이므로 오류 횟수에 넣지 않는다.
    if (!ok && pin) {
      socket.data.pinFails = (socket.data.pinFails ?? 0) + 1;
      if (socket.data.pinFails >= MAX_PIN_FAILS) socket.disconnect(true);
    }
    if (ok) games.forEach((game) => socket.emit(`${game.name}:state`, viewFor(game, socket)));
  });

  // 진행자 폰 자동 백업: 지금 상태 받기 / 백업으로 복구
  ctx.onAdmin(socket, 'backup:get', (ack) => ack?.({ bootId: BOOT_ID, at: Date.now(), data: snapshotAll() }));
  ctx.onAdmin(socket, 'backup:restore', (data, ack) => {
    if (!restoreAll(data)) return ack?.({ ok: false, error: '백업 형식이 올바르지 않습니다.' });
    // 접속해 있는 참가자: 백업에 있으면 복구된 이름·팀을 기기에 알려 주고,
    // 백업 이후에 처음 들어온 사람이면 접속할 때 보낸 이름으로 다시 등록한다.
    for (const s of io.sockets.sockets.values()) {
      if (s.data.isBoard) continue;
      const p = profiles.get(s.data.clientId);
      if (p?.name) s.emit('profile:set', p);
      else if (clean(s.handshake.auth?.name)) ctx.setProfile(s.data.clientId, s.handshake.auth);
    }
    ctx.broadcastAll();
    console.log('진행자 백업으로 상태를 복구했습니다.');
    ack?.({ ok: true, startedEmpty });
  });

  games.forEach((game) => game.attach(socket));

  socket.on('disconnect', () => {
    games.forEach((game) => game.onDisconnect?.(socket));
    ctx.broadcastAll();
  });

  ctx.broadcastAll();
});

// 열려 있는 화면이 몇 분마다 부른다. 호스팅(Render 무료 플랜)은 HTTP 요청이 한동안 없으면 서버를 재우기 때문.
app.get('/healthz', (req, res) => res.type('text').send('ok'));

app.use('/sounds', express.static(SOUNDS_DIR));

// 얼굴 아바타 이미지 (서버 메모리에만 있음). 주소에는 무작위 공개 id만 쓴다.
app.get('/avatar/:file', (req, res) => {
  const m = /^([0-9a-f]{12})\.jpg$/.exec(req.params.file);
  const img = m && ctx.gameByName('avatar').image(m[1]);
  if (!img) return res.sendStatus(404);
  res.set({ 'Cache-Control': 'no-cache', ETag: `"${img.v}"` });
  if (req.get('If-None-Match') === `"${img.v}"`) return res.sendStatus(304);
  res.type('image/jpeg').send(img.buf);
});

// 프로덕션: 빌드된 프론트엔드를 같은 서버에서 제공
const dist = path.join(root, 'dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res) => {
    // 없는 정적 파일(음원 등)은 index.html 대신 404
    if (path.extname(req.path)) return res.sendStatus(404);
    res.sendFile(path.join(dist, 'index.html'));
  });
}

httpServer.listen(PORT, () => {
  console.log(`서버 실행 중: http://localhost:${PORT}`);
  if (!process.env.ADMIN_PIN) console.log(`진행자 PIN (이번 실행에만 유효): ${ADMIN_PIN}`);
});

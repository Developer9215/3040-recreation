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
import { createDraw } from './games/draw.js';
import { createBingo } from './games/bingo.js';
import { createBuzzer } from './games/buzzer.js';
import { createRelay } from './games/relay.js';
import { createTap } from './games/tap.js';
import { createReaction } from './games/reaction.js';
import { createTiming } from './games/timing.js';
import { createPoll } from './games/poll.js';
import { createScore } from './games/score.js';
import { createNav } from './games/nav.js';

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
  isConnected: (clientId) => io.sockets.adapter.rooms.has(`client:${clientId}`),
  toClient: (clientId) => io.to(`client:${clientId}`),
  // 관리자 전용 이벤트 등록
  onAdmin: (socket, event, handler) =>
    socket.on(event, (...args) => {
      if (socket.data.isAdmin) handler(...args);
    }),
  // 소켓마다 볼 수 있는 정보가 달라(가짜 번호, 내 빙고판 등) 개별 뷰를 만들어 보낸다.
  broadcast: (game) => {
    for (const socket of io.sockets.sockets.values()) {
      socket.emit(`${game.name}:state`, game.view(socket));
    }
    save();
  },
  broadcastAll: () => games.forEach(ctx.broadcast),
};

const games = [
  createDetective(ctx, { tracksDir: path.join(SOUNDS_DIR, 'tracks') }),
  createGuess(ctx),
  createSketch(ctx, { wordsFile: path.join(CONTENT_DIR, 'sketch-words.txt') }),
  createBingo(ctx),
  createBuzzer(ctx),
  createRelay(ctx, { quizFile: path.join(CONTENT_DIR, 'quiz.txt') }),
  createTap(ctx),
  createReaction(ctx),
  createTiming(ctx),
  createPoll(ctx),
  createDraw(ctx),
  createScore(ctx),
  createNav(ctx),
];

// snapshot/restore를 구현한 게임(빙고, 점수판, 투표 질문 목록)만 파일에 저장된다.
for (const game of games) {
  const data = saved?.games?.[game.name];
  if (data && game.restore) game.restore(data);
}
const save = createSaver(DATA_FILE, () => ({
  profiles: [...profiles],
  games: Object.fromEntries(games.filter((g) => g.snapshot).map((g) => [g.name, g.snapshot()])),
}));

io.on('connection', (socket) => {
  const { clientId, name, team, board } = socket.handshake.auth ?? {};
  if (typeof clientId !== 'string' || !clientId || clientId.length > 64) {
    socket.disconnect(true);
    return;
  }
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
    ack?.({ ok });
    // 빈 값은 화면 진입 시 자동 확인이므로 오류 횟수에 넣지 않는다.
    if (!ok && pin) {
      socket.data.pinFails = (socket.data.pinFails ?? 0) + 1;
      if (socket.data.pinFails >= MAX_PIN_FAILS) socket.disconnect(true);
    }
    if (ok) games.forEach((game) => socket.emit(`${game.name}:state`, game.view(socket)));
  });

  games.forEach((game) => game.attach(socket));

  socket.on('disconnect', () => {
    games.forEach((game) => game.onDisconnect?.(socket));
    ctx.broadcastAll();
  });

  ctx.broadcastAll();
});

app.use('/sounds', express.static(SOUNDS_DIR));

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

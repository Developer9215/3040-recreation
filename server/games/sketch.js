// 그림 맞히기: 한 명이 폰에 제시어를 그리면 공용 보드와 모든 폰에 실시간으로 그려지고, 나머지는 폰에 답을 입력해 맞힌다.
// - 차례: 참가자가 돌아가며 그린다(팀전이면 팀이 번갈아 가며). 그리는 사람은 제시어 후보 3개 중 하나를 고르거나 직접 입력한다.
// - 정답: 띄어쓰기·대소문자를 무시하고 자동 채점, 비슷한 답은 진행자가 [정답 인정]. 가장 먼저 맞힌 사람이 나오면 그 차례가 끝난다.
// - 게임 점수: 개인전은 맞힌 사람 +정답 배점, 그린 사람 +출제 배점(기본 10·5). 팀전은 그린 사람의 팀원만 맞힐 수 있고
//   맞히면 그 팀 +정답 배점. 배점은 진행자가 정하고(points.js), 맞힌·그린 횟수만 세어 두었다가 배점으로 계산한다.
//   이 점수로 순위를 정하고, 끝나면 진행자가 [점수판에 일괄 반영]으로 점수판에 넣는다(또는 빠른 점수로 직접).
// - 힌트: 처음에는 없고, 제한 시간의 1/4이 지나면 글자 수, 3/4이 지나면 초성을 보여 준다.
// 제시어는 그리는 사람과 진행자에게만 보내고, 차례가 끝나기 전까지 다른 기기(공용 보드 포함)로 보내지 않는다.
// 그림 선은 상태(view)와 따로 sketch:draw 이벤트로 바로 전달하고, 화면을 새로 연 기기는 sketch:sync로 전체를 받는다.
import { readFileSync } from 'node:fs';
import { assignRanks } from '../util.js';
import { BOOT } from './points.js';

const MIN_PLAYERS = 2;
const MAX_WORD = 20;
const SECONDS = [60, 90, 120];
const CHOICES = 3;
const MAX_FEED = 30;
const MAX_STROKES = 3000;
const MAX_POINTS = 60000; // 한 차례 전체 좌표 수 상한
const MAX_CHUNK = 400; // 한 번에 받는 좌표 수(x, y 합계) 상한
const W = 800; // 그림판 좌표계 (4:3)
const H = 600;
const COLORS = 7; // 색 번호 0..6 (6 = 지우개)
const WIDTHS = 3;
const EXTEND_MS = 20000;
const GUESS_GAP_MS = 400; // 답 입력 간격 제한

const clean = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, MAX_WORD) : '');
const answerKey = (v) => v.replace(/\s/g, '').toLowerCase();

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** 제시어 파일: 한 줄에 하나, #으로 시작하는 줄과 빈 줄은 무시. 파일을 고치면 서버 재시작 없이 다음 차례부터 반영된다. */
export function loadWords(file) {
  try {
    const words = readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .map((line) => clean(line))
      .filter((line) => line && !line.startsWith('#'));
    return [...new Set(words)];
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('그림 제시어 파일을 읽지 못했습니다:', err.message);
    return [];
  }
}

/** 제시어 분야: '# 동물'처럼 띄어쓰기 없는 짧은 # 줄. (설명용 # 줄은 띄어쓰기가 있어 빠진다) 규칙 설명에 보여 준다. */
export function loadCategories(file) {
  try {
    const names = readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => /^#\s*\S{1,10}$/.test(line))
      .map((line) => line.replace(/^#\s*/, ''));
    return [...new Set(names)];
  } catch {
    return [];
  }
}

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
/** 힌트. level 1: 글자 수(○○○), level 2: 초성(ㄱㄹ). 띄어쓰기는 그대로 둔다. */
export function hintOf(word, level) {
  return [...word]
    .map((ch) => {
      if (ch === ' ') return ' ';
      const code = ch.charCodeAt(0) - 0xac00;
      if (level >= 2 && code >= 0 && code < 11172) return CHO[Math.floor(code / 588)];
      return level >= 2 && /[a-z0-9]/i.test(ch) ? ch : '○';
    })
    .join('');
}

/** 그리는 순서. 팀이 있으면 팀이 번갈아 나오게 섞는다. players: [{ id, teamKey }] */
export function drawOrder(players, perPerson) {
  const groups = new Map();
  for (const p of shuffle(players)) {
    if (!groups.has(p.teamKey)) groups.set(p.teamKey, []);
    groups.get(p.teamKey).push(p.id);
  }
  const lists = shuffle([...groups.values()]);
  const once = [];
  for (let i = 0; once.length < players.length; i++) {
    for (const list of lists) if (i < list.length) once.push(list[i]);
  }
  const order = [];
  for (let r = 0; r < perPerson; r++) order.push(...once);
  return order;
}

export function createSketch(ctx, { wordsFile }) {
  // status: idle(참가 대기) | choosing(그릴 사람이 제시어 고르는 중) | drawing | reveal(정답 공개) | ended
  const state = { round: 0, status: 'idle', mode: 'solo', seconds: 90, perPerson: 1 };
  const joined = new Set();
  let players = []; // { id, teamKey, teamName, solved(맞힌 횟수), drawn(내 그림을 누가 맞힌 횟수) }
  let order = []; // 그리는 사람 id 순서
  let turnIndex = -1;
  let turn = null; // { no, drawer, choices, word, startAt, endAt, hint, solver, solvedBy, strokes, points, endedBy }
  let feed = []; // { id, name, text, correct }
  const used = new Set(); // 이번 서버 실행에서 나온 제시어 (가능하면 반복하지 않음)
  const lastGuessAt = new Map();
  let timers = [];

  const nameOnly = (id) => ctx.profileOf(id).name || '이름 없음';
  const playerOf = (id) => players.find((p) => p.id === id);
  const isTeam = () => state.mode === 'team';
  const clearTimers = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };

  // 이 사람이 지금 답을 낼 수 있는지
  const canGuess = (id) => {
    if (state.status !== 'drawing' || !turn || id === turn.drawer) return false;
    const p = playerOf(id);
    if (!p) return false;
    return !isTeam() || p.teamKey === playerOf(turn.drawer)?.teamKey;
  };

  // 후보로 보여 준 단어는 고르지 않았어도 그 사람이 이미 본 단어이므로 모두 '나온 단어'로 친다.
  // 나오지 않은 단어를 다 쓸 때까지는 다시 나오지 않고, 다 쓰면 처음부터 다시 돈다.
  const pickChoices = () => {
    const words = loadWords(wordsFile);
    const picked = shuffle(words.filter((w) => !used.has(w))).slice(0, CHOICES);
    if (picked.length < CHOICES) {
      used.clear(); // 남은 단어를 먼저 쓰고, 모자라는 만큼만 새로 한 바퀴에서 채운다
      picked.push(...shuffle(words.filter((w) => !picked.includes(w))).slice(0, CHOICES - picked.length));
    }
    for (const w of picked) used.add(w);
    return picked;
  };

  // 배점(진행자 설정)으로 점수 계산. 팀전은 그린 사람 점수 없음
  const rule = () => ctx.pointRule('sketch');
  const breakdown = (solved, drawn) => {
    const r = rule();
    const solvePoints = solved * r.solve;
    const drawPoints = isTeam() ? 0 : drawn * r.draw;
    return { solved, drawn: isTeam() ? 0 : drawn, solvePoints, drawPoints, points: solvePoints + drawPoints };
  };
  const pointsOf = (p) => breakdown(p.solved, p.drawn).points;

  const standings = () => {
    if (isTeam()) {
      const groups = new Map();
      for (const p of players) {
        if (!groups.has(p.teamKey)) groups.set(p.teamKey, { key: p.teamKey, name: p.teamName, isTeam: p.teamKey.startsWith('t:'), members: 0, solved: 0, ids: [] });
        const g = groups.get(p.teamKey);
        g.members += 1;
        g.solved += p.solved;
        g.ids.push(p.id);
      }
      const list = [...groups.values()].map((g) => ({ ...g, ...breakdown(g.solved, 0) })).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'ko'));
      return assignRanks(list, (g) => g.points);
    }
    const list = players
      .map((p) => ({ id: p.id, name: nameOnly(p.id), ...breakdown(p.solved, p.drawn) }))
      .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'ko'));
    return assignRanks(list, (p) => p.points);
  };

  const sendCanvas = () => ctx.io.emit('sketch:canvas', { turn: turn?.no ?? 0, strokes: turn?.strokes ?? [] });

  const startTurn = (index) => {
    clearTimers();
    turnIndex = index;
    // 이번 판에서 빠진 사람의 차례는 건너뛴다
    while (turnIndex < order.length && !playerOf(order[turnIndex])) turnIndex += 1;
    if (turnIndex >= order.length) return finish();
    turn = {
      no: turnIndex + 1,
      drawer: order[turnIndex],
      choices: pickChoices(),
      word: '',
      startAt: null,
      endAt: null,
      hint: 0,
      solver: null,
      solvedBy: null,
      strokes: [],
      pointCount: 0,
      endedBy: null,
    };
    feed = [];
    state.status = 'choosing';
    sendCanvas();
    ctx.broadcast(game);
  };

  const scheduleDrawing = () => {
    clearTimers();
    const now = Date.now();
    const total = turn.endAt - turn.startAt;
    const at = (ms, fn) => timers.push(setTimeout(fn, Math.max(0, ms - now)));
    const hint = (level) => () => {
      if (state.status !== 'drawing' || turn.hint >= level) return;
      turn.hint = level;
      ctx.broadcast(game);
    };
    at(turn.startAt + total * 0.25, hint(1));
    at(turn.startAt + total * 0.75, hint(2));
    at(turn.endAt, () => endTurn('timeout'));
  };

  const endTurn = (endedBy) => {
    if (state.status !== 'drawing') return;
    clearTimers();
    turn.endedBy = endedBy;
    state.status = 'reveal';
    ctx.broadcast(game);
  };

  const finish = () => {
    clearTimers();
    state.status = 'ended';
    ctx.broadcast(game);
  };

  const solve = (id, by) => {
    turn.solver = id;
    turn.solvedBy = by;
    playerOf(id).solved += 1;
    const drawer = playerOf(turn.drawer);
    if (drawer) drawer.drawn += 1;
    feed.push({ id, name: nameOnly(id), text: '', correct: true });
    endTurn('solved');
  };

  const game = {
    name: 'sketch',

    /** 점수판 일괄 반영용 결과 (끝난 뒤에만). 팀전에서 팀이 없는 사람은 개인 점수로 */
    result() {
      if (state.status !== 'ended' || !players.length) return null;
      const rows = standings().map((s) => {
        const parts = [];
        if (!isTeam()) parts.push({ label: '출제', count: s.drawn, points: s.drawPoints });
        parts.push({ label: '정답', count: s.solved, points: s.solvePoints });
        const kind = isTeam() && s.isTeam ? 'team' : 'player';
        const key = kind === 'team' ? s.name : (s.id ?? s.ids[0]);
        return { kind, key, name: s.name, parts, total: s.points };
      });
      return { id: `sketch:${BOOT}:${state.round}`, title: '그림 맞히기', rows };
    },

    onMatchChange() {
      if (state.status === 'idle') for (const id of joined) if (!ctx.canPlay(id)) joined.delete(id);
    },

    view(socket) {
      const { clientId, isAdmin, isBoard } = socket.data;
      const me = playerOf(clientId);
      const drawing = state.status === 'drawing';
      const shown = state.status === 'reveal' || state.status === 'ended';
      const amDrawer = !!turn && turn.drawer === clientId && !shown;
      const view = {
        ...state,
        joined: joined.has(clientId),
        joinedCount: joined.size,
        total: players.length,
        totalTurns: order.length,
        words: isAdmin ? loadWords(wordsFile).length : undefined,
        categories: loadCategories(wordsFile), // 규칙 설명용 제시어 분야
        turn: turn && {
          no: turn.no,
          drawer: nameOnly(turn.drawer),
          drawerTeam: isTeam() ? playerOf(turn.drawer)?.teamName : '',
          drawerConnected: ctx.isConnected(turn.drawer),
          startAt: turn.startAt,
          endAt: turn.endAt,
          hint: drawing && turn.hint ? hintOf(turn.word, turn.hint) : null,
          // 제시어: 그리는 사람·진행자는 항상, 나머지는 차례가 끝난 뒤에만 (공용 보드 포함)
          word: amDrawer || isAdmin || shown ? turn.word : null,
          choices: (amDrawer || isAdmin) && state.status === 'choosing' ? turn.choices : null,
          solver: turn.solver ? nameOnly(turn.solver) : null,
          solverTeam: turn.solver && isTeam() ? playerOf(turn.solver)?.teamName : '',
          solvedBy: turn.solvedBy,
          endedBy: turn.endedBy,
        },
        feed: feed.slice(-MAX_FEED).map(({ id, ...f }) => ({ ...f, mine: id === clientId })),
        pointRule: rule(),
        standings: players.length ? standings().map(({ key, id, ids, ...s }) => ({ ...s, mine: id === clientId || (!!key && key === me?.teamKey) })) : [],
        me: me && {
          points: pointsOf(me),
          drawer: amDrawer,
          canGuess: canGuess(clientId),
          team: isTeam() && me.teamKey.startsWith('t:') ? me.teamName : '',
        },
        board: !!isBoard,
      };

      if (isAdmin) {
        view.joinedList = [...joined].map((id) => ({ id, name: ctx.nameOf(id), connected: ctx.isConnected(id) }));
        view.players = players.map((p) => ({
          id: p.id,
          name: ctx.nameOf(p.id),
          team: p.teamKey.startsWith('t:') ? p.teamName : '',
          points: pointsOf(p),
          connected: ctx.isConnected(p.id),
          canGuess: canGuess(p.id),
        }));
        // 진행자 화면: 틀린 답에 [정답 인정]을 누를 수 있도록 id를 함께 보낸다
        view.feed = feed.slice(-MAX_FEED).map((f) => ({ ...f, canAccept: !f.correct && canGuess(f.id) }));
      }
      return view;
    },

    attach(socket) {
      const { clientId } = socket.data;

      socket.on('sketch:join', () => {
        if (state.status !== 'idle' || joined.has(clientId) || !ctx.profileOf(clientId).name || !ctx.canPlay(clientId)) return;
        joined.add(clientId);
        ctx.broadcast(game);
      });

      // 화면을 새로 열었을 때 지금까지의 그림 전체
      socket.on('sketch:sync', (ack) => ack?.({ turn: turn?.no ?? 0, strokes: turn?.strokes ?? [] }));

      // 그리는 사람: 제시어 고르기 (후보 중 하나 또는 직접 입력)
      socket.on('sketch:choose', (word, ack) => {
        const value = clean(word);
        if (state.status !== 'choosing' || turn.drawer !== clientId) return ack?.({ ok: false, error: '지금은 제시어를 고를 수 없습니다.' });
        if (!value) return ack?.({ ok: false, error: '제시어를 입력해 주세요.' });
        turn.word = value;
        used.add(value);
        turn.startAt = Date.now();
        turn.endAt = turn.startAt + state.seconds * 1000;
        state.status = 'drawing';
        scheduleDrawing();
        ack?.({ ok: true });
        ctx.broadcast(game);
      });

      // 그리는 사람: 선 조각. { sid, c, w, pts: [x, y, x, y, ...] } (같은 sid면 이어서 그림)
      socket.on('sketch:draw', (chunk) => {
        if (state.status !== 'drawing' || turn.drawer !== clientId || !chunk || typeof chunk !== 'object') return;
        const { sid, c, w, pts } = chunk;
        if (typeof sid !== 'string' || sid.length > 24 || !Array.isArray(pts) || pts.length < 2 || pts.length > MAX_CHUNK || pts.length % 2) return;
        if (!Number.isInteger(c) || c < 0 || c >= COLORS || !Number.isInteger(w) || w < 0 || w >= WIDTHS) return;
        const clamped = [];
        for (let i = 0; i < pts.length; i += 2) {
          const x = Number(pts[i]);
          const y = Number(pts[i + 1]);
          if (!Number.isFinite(x) || !Number.isFinite(y)) return;
          clamped.push(Math.round(Math.min(W, Math.max(0, x))), Math.round(Math.min(H, Math.max(0, y))));
        }
        if (turn.pointCount + clamped.length > MAX_POINTS) return;
        let stroke = turn.strokes.at(-1);
        if (!stroke || stroke.sid !== sid) {
          if (turn.strokes.length >= MAX_STROKES || turn.strokes.some((s) => s.sid === sid)) return;
          stroke = { sid, c, w, pts: [] };
          turn.strokes.push(stroke);
        }
        stroke.pts.push(...clamped);
        turn.pointCount += clamped.length;
        socket.broadcast.emit('sketch:draw', { turn: turn.no, sid, c, w, pts: clamped });
      });

      socket.on('sketch:undo', () => {
        if (state.status !== 'drawing' || turn.drawer !== clientId || !turn.strokes.length) return;
        const removed = turn.strokes.pop();
        turn.pointCount -= removed.pts.length;
        sendCanvas();
      });

      socket.on('sketch:clear', () => {
        if (state.status !== 'drawing' || turn.drawer !== clientId) return;
        turn.strokes = [];
        turn.pointCount = 0;
        sendCanvas();
      });

      // 답 입력
      socket.on('sketch:answer', (text, ack) => {
        const value = clean(text);
        if (!canGuess(clientId) || !value) return ack?.({ ok: false });
        const now = Date.now();
        if (now - (lastGuessAt.get(clientId) ?? 0) < GUESS_GAP_MS) return ack?.({ ok: false });
        lastGuessAt.set(clientId, now);
        const correct = answerKey(value) === answerKey(turn.word);
        ack?.({ ok: true, correct });
        if (correct) return solve(clientId, 'auto');
        feed.push({ id: clientId, name: nameOnly(clientId), text: value, correct: false });
        if (feed.length > MAX_FEED * 2) feed = feed.slice(-MAX_FEED);
        ctx.broadcast(game);
      });

      // 시작. input: { mode, seconds, perPerson }
      ctx.onAdmin(socket, 'sketch:begin', (input, ack) => {
        if (state.status !== 'idle') return ack?.({ ok: false, error: '이미 진행 중입니다.' });
        const mode = input?.mode === 'team' ? 'team' : 'solo';
        const seconds = Number(input?.seconds);
        const perPerson = Number(input?.perPerson);
        if (!SECONDS.includes(seconds)) return ack?.({ ok: false, error: '제한 시간을 골라 주세요.' });
        if (![1, 2].includes(perPerson)) return ack?.({ ok: false, error: '한 사람이 그리는 횟수를 골라 주세요.' });
        const list = [...joined].filter(ctx.canPlay).map((id) => {
          const team = ctx.profileOf(id).team;
          return mode === 'team' && team ? { id, teamKey: `t:${team}`, teamName: team } : { id, teamKey: `p:${id}`, teamName: nameOnly(id) };
        });
        if (list.length < MIN_PLAYERS) return ack?.({ ok: false, error: `참가자가 ${MIN_PLAYERS}명 이상이어야 합니다.` });
        if (mode === 'team') {
          const teams = new Map();
          for (const p of list) teams.set(p.teamKey, (teams.get(p.teamKey) ?? 0) + 1);
          if (!list.some((p) => p.teamKey.startsWith('t:'))) return ack?.({ ok: false, error: '팀을 입력한 참가자가 없습니다. 개인전으로 진행하거나 점수판에서 팀을 정해 주세요.' });
          if (![...teams.values()].some((n) => n >= 2)) return ack?.({ ok: false, error: '팀전은 그린 사람의 팀원이 맞혀야 해서, 2명 이상인 팀이 있어야 합니다.' });
        }
        players = list.map((p) => ({ ...p, solved: 0, drawn: 0 }));
        // 팀전에서 혼자인 팀은 맞혀 줄 팀원이 없으므로 그리는 순서에서 뺀다
        const drawers = mode === 'team' ? players.filter((p) => players.some((q) => q !== p && q.teamKey === p.teamKey)) : players;
        order = drawOrder(drawers, perPerson);
        Object.assign(state, { round: state.round + 1, mode, seconds, perPerson });
        ack?.({ ok: true });
        startTurn(0);
      });

      // 진행자가 그릴 사람 대신 제시어를 정한다 (그리는 사람이 고르기 어려워할 때)
      ctx.onAdmin(socket, 'sketch:reroll', () => {
        if (state.status !== 'choosing') return;
        turn.choices = pickChoices();
        ctx.broadcast(game);
      });

      // 비슷한 답 정답 인정
      ctx.onAdmin(socket, 'sketch:accept', (id) => {
        if (!canGuess(id)) return;
        solve(id, 'admin');
      });

      ctx.onAdmin(socket, 'sketch:extend', () => {
        if (state.status !== 'drawing') return;
        turn.endAt += EXTEND_MS;
        scheduleDrawing();
        ctx.broadcast(game);
      });

      // 이번 차례 끝내기(정답 공개) / 고르는 중이면 다음 사람으로 넘기기
      ctx.onAdmin(socket, 'sketch:skip', () => {
        if (state.status === 'drawing') endTurn('skip');
        else if (state.status === 'choosing') startTurn(turnIndex + 1);
      });

      ctx.onAdmin(socket, 'sketch:next', () => {
        if (state.status === 'reveal') startTurn(turnIndex + 1);
      });

      ctx.onAdmin(socket, 'sketch:end', () => {
        if (['choosing', 'drawing', 'reveal'].includes(state.status)) finish();
      });


      // 참가자 제외. 대기 중이면 신청 취소, 진행 중이면 이번 판에서 뺀다(그리는 중이면 그 차례를 끝낸다).
      ctx.onAdmin(socket, 'sketch:remove', (id) => {
        if (state.status === 'idle') {
          if (!joined.delete(id)) return;
          return ctx.broadcast(game);
        }
        if (state.status === 'ended' || !playerOf(id)) return;
        players = players.filter((p) => p.id !== id);
        if (players.length < MIN_PLAYERS) return finish();
        if (turn?.drawer === id && state.status === 'choosing') return startTurn(turnIndex + 1);
        if (turn?.drawer === id && state.status === 'drawing') return endTurn('skip');
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'sketch:reset', () => {
        clearTimers();
        players = [];
        order = [];
        turnIndex = -1;
        turn = null;
        feed = [];
        joined.clear();
        state.status = 'idle';
        sendCanvas();
        ctx.broadcast(game);
      });
    },
  };

  return game;
}

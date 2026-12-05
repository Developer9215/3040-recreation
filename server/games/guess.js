// 양세찬 게임: 다른 사람이 정해 준 '내 제시어'를 나만 모른다. 질문으로 추리해서 폰에 답을 입력해 맞힌다.
// - 출제자 배정: 참가자마다 다른 참가자 한 명이 랜덤으로 제시어를 정해 준다. 팀전이면 다른 팀 사람이 정한다.
// - 게임 점수: 내 제시어를 맞히면 +정답 배점(팀전도 같음), 내가 정해 준 제시어를 그 사람이 맞히면 나도 +출제 배점
//   (기본 10·5, 진행자가 points.js에서 바꿈. 너무 어려운 제시어를 내지 않도록 출제 점수를 준다).
//   끝나면 진행자가 [점수판에 일괄 반영]으로 점수판에 넣는다(또는 빠른 점수로 직접).
//   팀전은 출제자가 항상 상대 팀이지만, 맞힌 쪽(10)이 출제 점수(5)보다 커서 승부가 난다.
//   진행자가 [인정 취소]를 하면 두 점수가 함께 빠지도록, 점수는 따로 쌓지 않고 맞힘 여부와 출제자로 매번 계산한다.
//   출제자가 이번 판에서 빠져 진행자가 대신 정한 제시어는 출제 점수가 없다. 진행자가 오타만 고친 경우는 원래 출제자 점수로 둔다.
// - 개인전: 점수 순(같으면 먼저 맞힌 사람). 팀전: 제한 시간 안에 팀원들이 얻은 점수 합(같으면 그 점수에 먼저 도달한 팀).
// - 정답 판정: 입력한 답을 자동 채점(띄어쓰기·대소문자 무시)하고, 비슷한 답은 진행자가 [정답 인정]한다.
// 본인의 제시어는 맞히거나 게임이 끝나기 전까지 본인 기기로 절대 보내지 않는다.
import { assignRanks } from '../util.js';
import { BOOT } from './points.js';

const MAX_WORD = 20;
const MIN_PLAYERS = 2;
const MIN_MINUTES = 1;
const MAX_MINUTES = 30;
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

/**
 * 출제자 배정. players: [{ id, teamKey }] → Map(대상 id → 출제자 id). 배정할 수 없으면 null.
 * 가능하면 모두가 한 명씩 맡도록 배정하고, 한 팀이 절반을 넘어 불가능하면 적게 맡은 사람부터 고르게 나눈다.
 */
export function assignWriters(players) {
  const eligible = (t) => players.filter((w) => w.id !== t.id && w.teamKey !== t.teamKey);
  if (players.some((t) => eligible(t).length === 0)) return null;
  for (let tries = 0; tries < 500; tries++) {
    const perm = shuffle(players);
    if (players.every((t, i) => perm[i].id !== t.id && perm[i].teamKey !== t.teamKey)) {
      return new Map(players.map((t, i) => [t.id, perm[i].id]));
    }
  }
  const load = new Map(players.map((p) => [p.id, 0]));
  const result = new Map();
  for (const t of shuffle(players).sort((a, b) => eligible(a).length - eligible(b).length)) {
    const candidates = shuffle(eligible(t));
    const min = Math.min(...candidates.map((c) => load.get(c.id)));
    const writer = candidates.find((c) => load.get(c.id) === min);
    load.set(writer.id, min + 1);
    result.set(t.id, writer.id);
  }
  return result;
}

export function createGuess(ctx) {
  // status: idle(참가 대기) | writing(제시어 정하는 중) | playing | ended
  const state = { round: 0, status: 'idle', mode: 'solo', minutes: 5, startedAt: null, endAt: null };
  const joined = new Set(); // 대기 중 참가 신청한 clientId
  // 이번 판 참가자. teamKey/teamName은 시작 시점의 팀으로 고정한다.
  // { id, no, teamKey, teamName, writer, word, solvedAt, solvedBy, attempts, lastGuess }
  let players = [];
  let endTimer = null;

  const byNo = (no) => players.find((p) => p.no === no);
  const nameOnly = (id) => ctx.profileOf(id).name || '이름 없음';
  const allSolved = () => players.length > 0 && players.every((p) => p.solvedAt);

  /**
   * 점수 계산. 반환: Map(id → { points, lastAt }). lastAt은 마지막으로 점수를 얻은 시각.
   * 맞힌 사람 +1(팀전 +2), 그 제시어의 출제자(이번 판 참가자일 때) +1.
   */
  const pointsMap = () => {
    const rule = ctx.pointRule('guess');
    // solved: 맞힌 수(0/1), wrote: 내가 정해 준 제시어를 맞힌 수
    const map = new Map(players.map((p) => [p.id, { points: 0, lastAt: 0, solved: 0, wrote: 0 }]));
    const give = (id, at, points, field) => {
      const e = map.get(id);
      if (!e) return;
      e.points += points;
      e[field] += 1;
      e.lastAt = Math.max(e.lastAt, at);
    };
    for (const p of players) {
      if (!p.solvedAt) continue;
      give(p.id, p.solvedAt, rule.solve, 'solved');
      if (p.writer) give(p.writer, p.solvedAt, rule.write, 'wrote');
    }
    return map;
  };

  // 개인전 순위: 점수 → 먼저 맞힌 사람. 0점이면 순위 없음
  const soloRanks = (pts) => {
    const list = players
      .filter((p) => pts.get(p.id).points > 0)
      .map((p) => ({ id: p.id, points: pts.get(p.id).points, at: p.solvedAt ?? Infinity }))
      .sort((a, b) => b.points - a.points || a.at - b.at);
    return new Map(assignRanks(list, (e) => `${e.points}|${e.at}`).map((e) => [e.id, e.rank]));
  };

  // 팀전 순위: 팀원 점수 합 → 그 점수에 먼저 도달한 팀(마지막으로 점수를 얻은 시각이 이른 팀)
  const teamStandings = (pts) => {
    const groups = new Map();
    for (const p of players) {
      if (!groups.has(p.teamKey)) groups.set(p.teamKey, { name: p.teamName, isTeam: p.teamKey.startsWith('t:'), members: 0, solved: 0, wrote: 0, points: 0, lastAt: 0, key: p.teamKey, ids: [] });
      const g = groups.get(p.teamKey);
      const e = pts.get(p.id);
      g.members += 1;
      g.ids.push(p.id);
      g.wrote += e.wrote;
      g.points += e.points;
      g.lastAt = Math.max(g.lastAt, e.lastAt);
      if (p.solvedAt) g.solved += 1;
    }
    const list = [...groups.values()];
    list.sort((a, b) => b.points - a.points || (a.points ? a.lastAt - b.lastAt : 0) || a.name.localeCompare(b.name, 'ko'));
    return assignRanks(list, (g) => `${g.points}|${g.points ? g.lastAt : ''}`);
  };

  const end = () => {
    clearTimeout(endTimer);
    endTimer = null;
    state.status = 'ended';
    ctx.broadcast(game);
  };

  const scheduleEnd = () => {
    clearTimeout(endTimer);
    endTimer = state.endAt ? setTimeout(end, Math.max(0, state.endAt - Date.now())) : null;
  };

  const markSolved = (p, by) => {
    p.solvedAt = Date.now();
    p.solvedBy = by;
    if (allSolved()) end();
    else ctx.broadcast(game);
  };

  const game = {
    name: 'guess',

    /** 점수판 일괄 반영용 결과 (끝난 뒤에만). 팀전에서 팀이 없는 사람은 개인 점수로 */
    result() {
      if (state.status !== 'ended' || !players.length) return null;
      const rule = ctx.pointRule('guess');
      const pts = pointsMap();
      const parts = (wrote, solved) => [
        { label: '출제', count: wrote, points: wrote * rule.write },
        { label: '정답', count: solved, points: solved * rule.solve },
      ];
      const rows =
        state.mode === 'team'
          ? teamStandings(pts).map((g) => ({
              kind: g.isTeam ? 'team' : 'player',
              key: g.isTeam ? g.name : g.ids[0],
              name: g.name,
              parts: parts(g.wrote, g.solved),
              total: g.points,
            }))
          : players
              .map((p) => ({ p, e: pts.get(p.id) }))
              .sort((a, b) => b.e.points - a.e.points)
              .map(({ p, e }) => ({ kind: 'player', key: p.id, name: nameOnly(p.id), parts: parts(e.wrote, e.solved), total: e.points }));
      return { id: `guess:${BOOT}:${state.round}`, title: '양세찬', rows };
    },

    // 참가 팀이 바뀌면 대기 중 신청에서 대상이 아닌 사람을 뺀다 (진행 중인 판은 그대로)
    onMatchChange() {
      if (state.status === 'idle') for (const id of joined) if (!ctx.canPlay(id)) joined.delete(id);
    },

    view(socket) {
      const { clientId, isAdmin } = socket.data;
      const { status } = state;
      const me = players.find((p) => p.id === clientId) ?? null;
      const ended = status === 'ended';
      const pts = pointsMap();
      const ranks = soloRanks(pts);
      const teams = state.mode === 'team' && players.length ? teamStandings(pts) : null;
      // 공용 보드는 본인도 볼 수 있으므로 진행 중에는 제시어를 띄우지 않는다.
      const showWords = ended || (status === 'playing' && !socket.data.isBoard);

      const view = {
        ...state,
        joined: joined.has(clientId),
        joinedCount: joined.size,
        total: players.length,
        written: players.filter((p) => p.word).length,
        solvedCount: players.filter((p) => p.solvedAt).length,
        // 다른 참가자 목록. 내 제시어는 맞히거나 게임이 끝나기 전까지 비운다.
        players: players.map((p) => ({
          no: p.no,
          name: nameOnly(p.id),
          team: p.teamKey.startsWith('t:') ? p.teamName : '',
          mine: p.id === clientId,
          word: showWords && (p.id !== clientId || p.solvedAt || ended) ? p.word : null,
          solved: !!p.solvedAt,
          rank: ranks.get(p.id) ?? null,
          points: pts.get(p.id).points,
          connected: ctx.isConnected(p.id),
        })),
        me: me && {
          no: me.no,
          solved: !!me.solvedAt,
          rank: ranks.get(me.id) ?? null,
          points: pts.get(me.id).points,
          // 내가 정해 준 제시어 중 맞힌 수 / 전체
          writeSolved: players.filter((p) => p.writer === clientId && p.solvedAt).length,
          writeTotal: players.filter((p) => p.writer === clientId).length,
          attempts: me.attempts,
          word: me.solvedAt || ended ? me.word : null,
          writer: me.writer ? nameOnly(me.writer) : null,
        },
        // 내가 정해 줘야 하는 제시어
        myWrites: players.filter((p) => p.writer === clientId).map((p) => ({ no: p.no, name: nameOnly(p.id), word: p.word })),
        teams: teams && teams.map(({ key, lastAt, ids, ...t }) => t),
        pointRule: ctx.pointRule('guess'),
      };

      if (isAdmin) {

        view.joinedList = [...joined].map((id) => ({
          id,
          name: ctx.nameOf(id),
          team: ctx.profileOf(id).team,
          connected: ctx.isConnected(id),
        }));
        view.players = players.map((p) => ({
          no: p.no,
          id: p.id,
          name: ctx.nameOf(p.id),
          team: p.teamKey.startsWith('t:') ? p.teamName : '',
          writer: p.writer ? ctx.nameOf(p.writer) : null,
          word: p.word,
          solved: !!p.solvedAt,
          solvedBy: p.solvedBy,
          rank: ranks.get(p.id) ?? null,
          points: pts.get(p.id).points,
          attempts: p.attempts,
          lastGuess: p.lastGuess,
          connected: ctx.isConnected(p.id),
        }));
      }
      return view;
    },

    attach(socket) {
      const { clientId } = socket.data;

      // 대기 중 참가 신청 (화면을 열면 자동으로 보낸다)
      socket.on('guess:join', () => {
        if (state.status !== 'idle' || joined.has(clientId) || !ctx.profileOf(clientId).name || !ctx.canPlay(clientId)) return;
        joined.add(clientId);
        ctx.broadcast(game);
      });

      // 출제자가 맡은 사람의 제시어를 정한다 (게임 시작 전까지 고칠 수 있음)
      socket.on('guess:write', (no, word, ack) => {
        const target = byNo(no);
        const value = clean(word);
        if (state.status !== 'writing' || !target || target.writer !== clientId) return ack?.({ ok: false, error: '지금은 제시어를 정할 수 없습니다.' });
        if (!value) return ack?.({ ok: false, error: '제시어를 입력해 주세요.' });
        target.word = value;
        ack?.({ ok: true });
        ctx.broadcast(game);
      });

      // 내 제시어 맞히기
      socket.on('guess:answer', (text, ack) => {
        const me = players.find((p) => p.id === clientId);
        const value = clean(text);
        if (state.status !== 'playing' || !me || me.solvedAt || !value) return ack?.({ ok: false });
        me.attempts += 1;
        me.lastGuess = value;
        const correct = answerKey(value) === answerKey(me.word);
        ack?.({ ok: true, correct });
        if (correct) markSolved(me, 'auto');
        else ctx.broadcast(game); // 진행자 화면에 시도 횟수·마지막 답 갱신
      });

      // 출제자 배정 + 제시어 정하기 시작. input: { mode, minutes }
      ctx.onAdmin(socket, 'guess:begin', (input, ack) => {
        if (state.status !== 'idle') return ack?.({ ok: false, error: '이미 진행 중입니다.' });
        const mode = input?.mode === 'team' ? 'team' : 'solo';
        const minutes = Number(input?.minutes);
        if (mode === 'team' && !(Number.isInteger(minutes) && minutes >= MIN_MINUTES && minutes <= MAX_MINUTES)) {
          return ack?.({ ok: false, error: `제한 시간은 ${MIN_MINUTES}~${MAX_MINUTES}분으로 정해 주세요.` });
        }
        const list = [...joined].filter(ctx.canPlay).map((id) => {
          const team = ctx.profileOf(id).team;
          return mode === 'team' && team
            ? { id, teamKey: `t:${team}`, teamName: team }
            : { id, teamKey: `p:${id}`, teamName: nameOnly(id) };
        });
        if (list.length < MIN_PLAYERS) return ack?.({ ok: false, error: `참가자가 ${MIN_PLAYERS}명 이상이어야 합니다.` });
        if (mode === 'team' && !list.some((p) => p.teamKey.startsWith('t:'))) {
          return ack?.({ ok: false, error: '팀을 입력한 참가자가 없습니다. 개인전으로 진행하거나 점수판에서 팀을 정해 주세요.' });
        }
        const writers = assignWriters(list);
        if (!writers) return ack?.({ ok: false, error: '모두 같은 팀이라 다른 팀 출제자를 배정할 수 없습니다.' });
        players = shuffle(list).map((p, i) => ({
          ...p,
          no: i + 1,
          writer: writers.get(p.id),
          word: '',
          solvedAt: null,
          solvedBy: null,
          attempts: 0,
          lastGuess: '',
        }));
        Object.assign(state, { round: state.round + 1, status: 'writing', mode, minutes: mode === 'team' ? minutes : state.minutes, startedAt: null, endAt: null });
        ack?.({ ok: true });
        ctx.broadcast(game);
      });

      // 출제자 다시 배정 (입력된 제시어는 지운다)
      ctx.onAdmin(socket, 'guess:reassign', () => {
        if (state.status !== 'writing') return;
        const writers = assignWriters(players);
        if (!writers) return;
        for (const p of players) Object.assign(p, { writer: writers.get(p.id), word: '' });
        ctx.broadcast(game);
      });

      // 진행자가 제시어를 직접 정하거나 고친다 (출제자가 나간 경우, 오타 등)
      ctx.onAdmin(socket, 'guess:setWord', (no, word) => {
        const target = byNo(no);
        const value = clean(word);
        if (!target || !value || target.solvedAt || !['writing', 'playing'].includes(state.status)) return;
        target.word = value;
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'guess:start', (ack) => {
        if (state.status !== 'writing') return ack?.({ ok: false, error: '제시어 정하기 단계가 아닙니다.' });
        const missing = players.filter((p) => !p.word).length;
        if (missing) return ack?.({ ok: false, error: `아직 제시어가 정해지지 않은 사람이 ${missing}명 있습니다.` });
        state.status = 'playing';
        state.startedAt = Date.now();
        state.endAt = state.mode === 'team' ? state.startedAt + state.minutes * 60000 : null;
        scheduleEnd();
        ack?.({ ok: true });
        ctx.broadcast(game);
      });

      // 정답 인정 / 인정 취소
      ctx.onAdmin(socket, 'guess:accept', (no) => {
        const p = byNo(no);
        if (state.status !== 'playing' || !p) return;
        if (p.solvedAt) {
          p.solvedAt = null;
          p.solvedBy = null;
          ctx.broadcast(game);
        } else {
          markSolved(p, 'admin');
        }
      });

      // 팀전 시간 연장 (분)
      ctx.onAdmin(socket, 'guess:extend', (minutes) => {
        if (state.status !== 'playing' || !state.endAt || ![1, -1].includes(minutes)) return;
        state.endAt = Math.max(Date.now() + 10000, state.endAt + minutes * 60000);
        scheduleEnd();
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'guess:end', () => {
        if (state.status === 'playing') end();
      });


      // 참가자 제외. 대기 중이면 신청 취소, 진행 중이면 이번 판에서 뺀다(그 사람이 맡았던 출제는 진행자가 대신 정함).
      ctx.onAdmin(socket, 'guess:remove', (id) => {
        if (state.status === 'idle') {
          if (!joined.delete(id)) return;
        } else if (state.status === 'ended') {
          return;
        } else {
          const before = players.length;
          players = players.filter((p) => p.id !== id);
          if (players.length === before) return;
          for (const p of players) if (p.writer === id) p.writer = null;
          if (state.status === 'playing' && allSolved()) return end();
        }
        ctx.broadcast(game);
      });

      // 처음으로. 참가 신청도 비우며, 화면을 열어 둔 참가자는 자동으로 다시 신청된다.
      ctx.onAdmin(socket, 'guess:reset', () => {
        clearTimeout(endTimer);
        endTimer = null;
        players = [];
        joined.clear();
        Object.assign(state, { status: 'idle', startedAt: null, endAt: null });
        ctx.broadcast(game);
      });
    },
  };

  return game;
}

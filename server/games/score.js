// 누적 점수판: 진행자가 개인/팀에 점수를 부여·수정한다. 참가자 정보(이름·팀) 관리도 여기서 한다.
// 최종 팀 점수 = 팀에 직접 준 점수 + 지금 그 팀에 속한 팀원들의 개인 점수 합계.
// 진행자가 합산을 끄면 팀에 직접 준 점수만으로 순위를 매긴다.
// 진행자가 [최종 팀 점수 공개]를 누르기 전에는 참가자에게 최종 합계를 보여 주지 않는다.
// 점수가 바뀔 때마다 기록(누구에게 몇 점, 어느 게임에서)을 남기고, 진행자는 기록에서 하나씩 되돌릴 수 있다.
// 점수는 게임이 자동으로 주지 않는다. 진행자가 게임 결과를 보고 빠른 점수(10점 단위)로 직접 준다.
import { assignRanks } from '../util.js';

const MAX_SCORE = 100000;
const isScore = (n) => Number.isInteger(n) && Math.abs(n) <= MAX_SCORE;
const MAX_LOG = 300;
const MAX_NOTE = 30;
const cleanNote = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, MAX_NOTE) : '');

export function createScore(ctx) {
  const playerScores = new Map(); // clientId -> 점수
  const teamScores = new Map(); // 팀 이름 -> 점수
  let revealed = false; // 최종 팀 점수 공개 여부
  let includeMembers = true; // 최종 팀 점수에 팀원 개인 점수를 합산할지
  // 점수 기록: { id, at, kind, key, name, delta, note, undone }. name은 기록 당시 이름(나중에 삭제돼도 읽을 수 있게)
  let log = [];
  let nextLogId = 1;

  const record = (kind, key, delta, note) => {
    const name = kind === 'team' ? key : ctx.profileOf(key).name || '이름 없음';
    const id = nextLogId++;
    log.push({ id, at: Date.now(), kind, key, name, delta, note: cleanNote(note), undone: false });
    if (log.length > MAX_LOG) log = log.slice(-MAX_LOG);
    return id;
  };

  // kind에 맞는 점수표와 유효한 key인지 확인
  const target = (kind, key) => {
    if (kind === 'team') return typeof key === 'string' && key && key.length <= 20 ? teamScores : null;
    if (kind === 'player') return ctx.profiles.has(key) ? playerScores : null;
    return null;
  };

  const game = {
    name: 'score',

    // 서버 재시작 대비 저장/복구
    snapshot: () => ({ players: [...playerScores], teams: [...teamScores], revealed, includeMembers, log, nextLogId }),
    restore(data) {
      playerScores.clear();
      teamScores.clear();
      for (const [id, score] of data.players ?? []) playerScores.set(id, score);
      for (const [name, score] of data.teams ?? []) teamScores.set(name, score);
      revealed = !!data.revealed;
      includeMembers = data.includeMembers !== false;
      log = Array.isArray(data.log) ? data.log : [];
      nextLogId = Number.isInteger(data.nextLogId) ? data.nextLogId : log.length + 1;
    },

    view(socket) {
      const { clientId, isAdmin } = socket.data;
      const myTeam = ctx.profileOf(clientId).team;
      const members = new Map(); // 팀 이름 -> 인원
      const memberScores = new Map(); // 팀 이름 -> 팀원 개인 점수 합계
      const players = [];
      for (const [id, { name, team }] of ctx.profiles) {
        if (!name) continue;
        const score = playerScores.get(id) ?? 0;
        if (team) {
          members.set(team, (members.get(team) ?? 0) + 1);
          memberScores.set(team, (memberScores.get(team) ?? 0) + score);
        }
        const row = { name, team, score, me: id === clientId, face: ctx.faceOf(id) };
        if (isAdmin) Object.assign(row, { id, connected: ctx.isConnected(id) });
        players.push(row);
      }
      // 팀 목록 = 참가자가 입력한 팀 + 점수가 기록된 팀
      const teams = [...new Set([...members.keys(), ...teamScores.keys()])].map((name) => ({
        name,
        members: members.get(name) ?? 0,
        score: teamScores.get(name) ?? 0,
        mine: name === myTeam,
      }));
      const byScore = (a, b) => b.score - a.score || a.name.localeCompare(b.name, 'ko');
      const view = {
        revealed,
        includeMembers,
        teams: assignRanks(teams.sort(byScore), (t) => t.score),
        players: assignRanks(players.sort(byScore), (p) => p.score),
        final: null,
      };
      // 최종 팀 순위: 진행자에게는 항상(미리보기), 참가자에게는 공개 후에만
      if (revealed || isAdmin) {
        const final = view.teams.map((t) => {
          const memberScore = includeMembers ? (memberScores.get(t.name) ?? 0) : 0;
          return { name: t.name, members: t.members, mine: t.mine, teamScore: t.score, memberScore, score: t.score + memberScore };
        });
        view.final = assignRanks(final.sort(byScore), (t) => t.score);
      }
      // 점수 기록은 진행자에게만 (최근 순)
      if (isAdmin) view.log = log.slice(-100).reverse();
      return view;
    },

    attach(socket) {
      // note: 어느 게임·이유로 준 점수인지 (기록용, 선택)
      ctx.onAdmin(socket, 'score:add', (kind, key, delta, note) => {
        if (add(kind, key, delta, note)) ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'score:set', (kind, key, value) => {
        const scores = target(kind, key);
        if (!scores || !isScore(value)) return;
        const delta = value - (scores.get(key) ?? 0);
        if (delta === 0) return;
        scores.set(key, value);
        record(kind, key, delta, '직접 수정');
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'score:reveal', (on) => {
        revealed = !!on;
        ctx.broadcast(game);
      });

      // 최종 팀 점수 계산 방식: true면 팀 점수 + 개인 점수 합계, false면 팀 점수만
      ctx.onAdmin(socket, 'score:includeMembers', (on) => {
        includeMembers = !!on;
        ctx.broadcast(game);
      });

      // 기록 하나 되돌리기 (그 점수만큼 빼고, 기록에 되돌림 표시). 다시 누르면 되돌림 취소
      ctx.onAdmin(socket, 'score:undo', (id) => {
        if (toggleUndo(log.find((e) => e.id === id))) ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'score:resetAll', () => {
        playerScores.clear();
        teamScores.clear();
        log = [];
        revealed = false;
        ctx.broadcast(game);
      });

      // 참가자의 팀 변경 (오타 수정, 팀 재배정). 해당 참가자 기기에도 반영한다.
      ctx.onAdmin(socket, 'score:setTeam', (id, team) => {
        if (!ctx.profiles.has(id)) return;
        ctx.setProfile(id, { name: ctx.profileOf(id).name, team });
        ctx.toClient(id).emit('profile:set', ctx.profileOf(id));
        ctx.broadcastAll();
      });

      // 참가자 목록에서 삭제 (진행자 본인, 중복 접속, 게임에 참가하지 않는 사람 등).
      // 접속 중인 기기는 이름이 지워져 이름 입력 화면으로 돌아간다(다시 이름을 적으면 새로 참가).
      const removePlayer = (id) => {
        if (!ctx.profiles.has(id)) return false;
        ctx.profiles.delete(id);
        playerScores.delete(id);
        ctx.gameByName('avatar')?.remove(id);
        ctx.toClient(id).emit('profile:set', { name: '', team: '' });
        return true;
      };

      // 목록에서 삭제: 참가자 또는 팀원이 없는 팀
      ctx.onAdmin(socket, 'score:remove', (kind, key) => {
        if (kind === 'team') teamScores.delete(key);
        else if (kind !== 'player' || !removePlayer(key)) return;
        ctx.broadcastAll();
      });

      // 접속이 끊긴 참가자 한꺼번에 삭제
      ctx.onAdmin(socket, 'score:removeOffline', (ack) => {
        const ids = [...ctx.profiles.keys()].filter((id) => !ctx.isConnected(id));
        ids.forEach(removePlayer);
        ack?.({ ok: true, removed: ids.length });
        if (ids.length) ctx.broadcastAll();
      });
    },
  };

  /** 기록 하나 되돌리기/되돌림 취소. 바뀌었으면 true */
  const toggleUndo = (entry) => {
    if (!entry) return false;
    const scores = target(entry.kind, entry.key);
    if (!scores) return false;
    const next = (scores.get(entry.key) ?? 0) + (entry.undone ? entry.delta : -entry.delta);
    if (!isScore(next)) return false;
    scores.set(entry.key, next);
    entry.undone = !entry.undone;
    return true;
  };

  /** 게임 결과 일괄 반영: rows [{ kind, key, total }] → 남긴 기록 id 목록 (points.js) */
  game.addMany = (rows, note) => rows.map((r) => add(r.kind, r.key, r.total, note)).filter(Boolean);

  /** 일괄 반영 되돌리기: 아직 되돌리지 않은 기록만 되돌린다 */
  game.undoIds = (ids) => {
    for (const id of ids) {
      const entry = log.find((e) => e.id === id);
      if (entry && !entry.undone) toggleUndo(entry);
    }
    ctx.broadcast(game);
  };

  /** 점수 하나 더하기 (기록 포함). 성공하면 기록 id, 범위를 벗어나면 false */
  const add = (kind, key, delta, note) => {
    const scores = target(kind, key);
    const next = (scores?.get(key) ?? 0) + delta;
    if (!scores || !isScore(delta) || !isScore(next) || delta === 0) return false;
    scores.set(key, next);
    return record(kind, key, delta, note);
  };

  return game;
}

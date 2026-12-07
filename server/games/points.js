// 게임 결과 배점과 점수판 일괄 반영.
// - 배점은 진행자가 게임별로 정한다(기본값 아래). 그림 맞히기·양세찬은 게임 안 점수도 이 배점으로 계산한다.
// - 게임이 끝나면 각 게임의 result()가 { id, title, rows } 를 내고, 진행자가 [점수판에 일괄 반영]을 누를 때만 점수판에 들어간다.
//   (게임이 자동으로 점수를 넣지는 않는다. 진행자는 그대로 빠른 점수로 따로 줄 수도 있다.)
// - 같은 결과는 한 번만 반영된다. [반영 취소]로 그 결과로 넣은 점수를 한꺼번에 되돌린다.
// rows: [{ kind: 'player'|'team', key, name, parts: [{ label, count, points }], total }]

const MAX_POINT = 1000;
const MAX_RANKS = 5;
// 서버를 다시 켜면 게임 판 번호가 처음부터 다시 시작하므로, 결과 id에 실행마다 다른 값을 붙여 예전 반영 기록과 섞이지 않게 한다.
export const BOOT = Date.now().toString(36);

export const DEFAULT_RULES = {
  sketch: { solve: 10, draw: 5 },
  guess: { solve: 10, write: 5 },
  tap: { ranks: [30, 20, 10] },
  reaction: { ranks: [30, 20, 10] },
  timing: { ranks: [30, 20, 10] },
  balloon: { ranks: [30, 20, 10] },
  bingo: { ranks: [30, 20, 10] },
  relay: { win: 20 },
  chain: { success: 10 },
};

const isPoint = (n) => Number.isInteger(n) && n >= 0 && n <= MAX_POINT;
const copy = (rule) => JSON.parse(JSON.stringify(rule));

/** 배점 검사: 기본값과 같은 모양이어야 한다. 잘못되면 null */
function cleanRule(name, input) {
  const base = DEFAULT_RULES[name];
  if (!base || !input || typeof input !== 'object') return null;
  if (base.ranks) {
    const ranks = Array.isArray(input.ranks) ? input.ranks.map(Number) : null;
    if (!ranks || !ranks.length || ranks.length > MAX_RANKS || !ranks.every(isPoint)) return null;
    return { ranks };
  }
  const rule = {};
  for (const key of Object.keys(base)) {
    const v = Number(input[key]);
    if (!isPoint(v)) return null;
    rule[key] = v;
  }
  return rule;
}

/** 순위 배점으로 결과 줄 만들기. list: [{ rank, kind, key, name }] (순위 없는 줄은 건너뜀) */
export function rankRows(list, ranks) {
  return list
    .filter((e) => e.rank && e.rank <= ranks.length && ranks[e.rank - 1] > 0)
    .map(({ rank, kind, key, name }) => ({ kind, key, name, parts: [{ label: `${rank}등`, count: 1, points: ranks[rank - 1] }], total: ranks[rank - 1] }));
}

export function createPoints(ctx) {
  const rules = copy(DEFAULT_RULES);
  const applied = new Map(); // 게임 이름 -> { resultId, logIds, at }

  // 반영할 때의 점수 내역 (반영 뒤에 [정답 인정 취소]·[성공 취소] 등으로 결과가 바뀌었는지 알아보려고)
  const signature = (rows) => JSON.stringify(rows.filter((r) => r.total).map((r) => [r.kind, r.key, r.total]));

  ctx.pointRule = (name) => rules[name];
  /** 이 게임의 일괄 반영 되돌리기 (반영 기록이 있었으면 true) */
  ctx.undoResult = (name) => {
    const entry = applied.get(name);
    if (!entry) return false;
    ctx.gameByName('score').undoIds(entry.logIds);
    applied.delete(name);
    return true;
  };
  /** 이 결과의 반영 상태: null(안 함) | 'applied' | 'changed'(반영한 뒤 결과가 바뀜) */
  ctx.resultApplied = (name, result) => {
    const entry = applied.get(name);
    if (!result || entry?.resultId !== result.id) return null;
    return entry.sig === signature(result.rows) ? 'applied' : 'changed';
  };

  const game = {
    name: 'points',

    snapshot: () => ({ rules, applied: [...applied] }),
    restore(data) {
      for (const name of Object.keys(DEFAULT_RULES)) {
        const rule = cleanRule(name, data.rules?.[name]);
        if (rule) rules[name] = rule;
      }
      applied.clear();
      for (const e of Array.isArray(data.applied) ? data.applied : []) {
        if (Array.isArray(e) && DEFAULT_RULES[e[0]] && Array.isArray(e[1]?.logIds)) applied.set(e[0], e[1]);
      }
    },

    view: (socket) => (socket.data.isAdmin ? { rules, defaults: DEFAULT_RULES } : { rules }),

    attach(socket) {
      ctx.onAdmin(socket, 'points:set', (name, input, ack) => {
        const rule = cleanRule(name, input);
        if (!rule) return ack?.({ ok: false, error: `배점은 0~${MAX_POINT} 사이 정수로 적어 주세요.` });
        rules[name] = rule;
        ack?.({ ok: true });
        ctx.broadcastAll(); // 그림 맞히기·양세찬의 게임 안 점수도 바뀐다
      });

      ctx.onAdmin(socket, 'points:apply', (name, ack) => {
        const result = ctx.gameByName(name)?.result?.();
        if (!result) return ack?.({ ok: false, error: '아직 반영할 결과가 없어요.' });
        if (ctx.resultApplied(name, result)) return ack?.({ ok: false, error: '이미 점수판에 반영한 결과예요. 다시 넣으려면 먼저 [반영 취소]를 눌러 주세요.' });
        const rows = result.rows.filter((r) => r.total);
        if (!rows.length) return ack?.({ ok: false, error: '점수를 받을 사람이 없어요.' });
        const logIds = ctx.gameByName('score').addMany(rows, `${result.title} 결과`);
        applied.set(name, { resultId: result.id, logIds, sig: signature(result.rows), at: Date.now() });
        ack?.({ ok: true, count: logIds.length });
        ctx.broadcastAll();
      });

      ctx.onAdmin(socket, 'points:undo', (name, ack) => {
        if (!ctx.undoResult(name)) return ack?.({ ok: false, error: '되돌릴 반영 기록이 없어요.' });
        ack?.({ ok: true });
        ctx.broadcastAll();
      });
    },
  };
  return game;
}

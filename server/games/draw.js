// 경품 추첨: 참가자 이름이 적힌 구슬을 핀 코스에 떨어뜨려 당첨자를 정한다.
// 당첨 방식은 진행자가 고른다: 먼저 도착한 순서(first) 또는 늦게 도착한 순서(last).
// 서버가 시드로 물리 계산을 끝까지 돌려 결과를 확정하고, 화면들은 같은 시드로 같은 장면을 재생한다.
// 결과(당첨자)는 연출이 끝나는 시각이 되어야 공개한다.
import { randomInt } from 'node:crypto';
import { fastRate, runRace, timeline } from '../../shared/marbles.js';

const LEAD_MS = 3500; // 시작 버튼 후 카운트다운
const HOLD_MS = 1500; // 마지막 당첨자 도착 후 결과 발표까지
const MAX_ENTRANTS = 60;
const MAX_NAMES = 60;
const MAX_PRIZES = 30;
const clean = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

export function createDraw(ctx) {
  // 저장되는 설정
  let manual = []; // 진행자가 직접 넣은 이름 { id, name }
  const excluded = new Set(); // 추첨에서 뺀 대상 key
  let excludeWinners = true; // 이미 당첨된 사람 제외
  let mode = 'first'; // 당첨 방식: first(먼저 도착) | last(늦게 도착)
  let prizes = []; // { id, name, count }
  let history = []; // { id, prize, winners: [{ key, name }], at }
  let seq = 0;

  // 진행 중인 추첨 (저장하지 않음)
  // status: idle | rolling | done
  let draw = { round: 0, status: 'idle' };
  let revealTimer = null;

  const nextId = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;
  const winnerKeys = () => new Set(history.flatMap((h) => h.winners.map((w) => w.key)));

  // 추첨 대상 후보: 이름을 등록한 참가자 + 직접 넣은 이름
  const pool = () => {
    const won = winnerKeys();
    const list = [];
    for (const [id, { name }] of ctx.profiles) {
      if (!name) continue;
      list.push({ key: `p:${id}`, name, clientId: id, auto: true });
    }
    for (const m of manual) list.push({ key: `m:${m.id}`, name: m.name, clientId: null, auto: false });
    return list.map((e) => {
      const isWinner = won.has(e.key);
      return { ...e, excluded: excluded.has(e.key), won: isWinner, eligible: !excluded.has(e.key) && !(excludeWinners && isWinner) };
    });
  };

  const reveal = () => {
    clearTimeout(revealTimer);
    revealTimer = null;
    if (draw.status !== 'rolling') return;
    draw.status = 'done';
    history.push({ id: nextId(), prizeId: draw.prizeId, prize: draw.prize, winners: draw.winners.map(({ key, name }) => ({ key, name })), at: Date.now() });
    ctx.broadcast(game);
  };

  const game = {
    name: 'draw',

    snapshot: () => ({ manual, excluded: [...excluded], excludeWinners, mode, prizes, history }),
    restore(data) {
      manual = Array.isArray(data.manual) ? data.manual : [];
      excluded.clear();
      for (const k of data.excluded ?? []) excluded.add(k);
      excludeWinners = data.excludeWinners !== false;
      mode = data.mode === 'last' ? 'last' : 'first';
      prizes = Array.isArray(data.prizes) ? data.prizes : [];
      history = Array.isArray(data.history) ? data.history : [];
    },

    view(socket) {
      const { clientId, isAdmin } = socket.data;
      const myKey = `p:${clientId}`;
      const revealed = draw.status === 'done';
      const view = {
        round: draw.round,
        status: draw.status,
        prize: draw.prize ?? '',
        count: draw.count ?? 0,
        // 진행 중이면 그 판의 방식, 아니면 다음 판에 쓸 방식
        mode: draw.mode ?? mode,
        nextMode: mode,
        excludeWinners, // 규칙 설명용 (이미 당첨된 사람 제외 여부)
        // 재생에 필요한 정보: 시드와 출발 순서(구슬 번호 = 배열 순서)
        seed: draw.seed ?? null,
        entrants: draw.entrants?.map((e) => ({ name: e.name, mine: e.key === myKey })) ?? [],
        startAt: draw.startAt ?? null,
        firstStep: draw.firstStep ?? null,
        endStep: draw.endStep ?? null,
        revealAt: draw.revealAt ?? null,
        // 진행자가 고른 공용 보드 카메라 대상 (구슬 번호, null이면 자동). seq가 바뀔 때마다 보드가 따라간다.
        camera: draw.camera ?? { focus: null, seq: 0 },
        winners: revealed ? draw.winners.map((w, i) => ({ rank: i + 1, name: w.name, index: w.index, mine: w.key === myKey })) : null,
        history: history.map((h) => ({ prize: h.prize, winners: h.winners.map((w) => ({ name: w.name, mine: w.key === myKey })) })),
        prizes: prizes.map((p) => ({ name: p.name, count: p.count, done: history.some((h) => h.prizeId === p.id) })),
      };
      if (isAdmin) {
        view.pool = pool().map(({ clientId: id, ...e }) => ({ ...e, connected: id ? ctx.isConnected(id) : null }));
        view.manual = manual;
        view.prizes = prizes.map((p) => ({ ...p, done: history.some((h) => h.prizeId === p.id) }));
        view.history = history.map((h) => ({ id: h.id, prize: h.prize, winners: h.winners }));
        // 진행자도 발표 전에는 결과를 보지 않는다(같은 화면을 띄워 둘 수 있으므로)
      }
      return view;
    },

    attach(socket) {
      const changed = () => ctx.broadcast(game);

      ctx.onAdmin(socket, 'draw:addName', (name) => {
        const value = clean(name, 20);
        if (!value || manual.length >= MAX_NAMES) return;
        manual.push({ id: nextId(), name: value });
        changed();
      });

      ctx.onAdmin(socket, 'draw:removeName', (id) => {
        manual = manual.filter((m) => m.id !== id);
        excluded.delete(`m:${id}`);
        changed();
      });

      // 대상에서 빼기 / 다시 넣기
      ctx.onAdmin(socket, 'draw:toggle', (key) => {
        if (typeof key !== 'string') return;
        if (excluded.has(key)) excluded.delete(key);
        else excluded.add(key);
        changed();
      });

      ctx.onAdmin(socket, 'draw:excludeWinners', (on) => {
        excludeWinners = !!on;
        changed();
      });

      ctx.onAdmin(socket, 'draw:mode', (value) => {
        if (value !== 'first' && value !== 'last') return;
        mode = value;
        changed();
      });

      ctx.onAdmin(socket, 'draw:prizeAdd', (input) => {
        const name = clean(input?.name, 30);
        const count = Number(input?.count);
        if (!name || !Number.isInteger(count) || count < 1 || count > 10 || prizes.length >= MAX_PRIZES) return;
        prizes.push({ id: nextId(), name, count });
        changed();
      });

      ctx.onAdmin(socket, 'draw:prizeRemove', (id) => {
        prizes = prizes.filter((p) => p.id !== id);
        changed();
      });

      ctx.onAdmin(socket, 'draw:prizeMove', (id, dir) => {
        const i = prizes.findIndex((p) => p.id === id);
        const j = i + (dir === -1 ? -1 : 1);
        if (i < 0 || j < 0 || j >= prizes.length) return;
        [prizes[i], prizes[j]] = [prizes[j], prizes[i]];
        changed();
      });

      // 추첨 시작. input: { prizeId } 또는 { name, count } (경품 목록 없이 바로)
      ctx.onAdmin(socket, 'draw:start', (input, ack) => {
        if (draw.status === 'rolling') return ack?.({ ok: false, error: '추첨이 진행 중입니다.' });
        const prize = prizes.find((p) => p.id === input?.prizeId);
        const count = prize ? prize.count : Number(input?.count);
        const prizeName = prize ? prize.name : clean(input?.name, 30);
        if (!Number.isInteger(count) || count < 1 || count > 10) return ack?.({ ok: false, error: '당첨 인원은 1~10명으로 정해 주세요.' });
        const eligible = pool().filter((e) => e.eligible);
        if (eligible.length < 2) return ack?.({ ok: false, error: '추첨 대상이 2명 이상이어야 합니다.' });
        if (eligible.length > MAX_ENTRANTS) return ack?.({ ok: false, error: `추첨 대상은 ${MAX_ENTRANTS}명까지입니다.` });
        if (count >= eligible.length) return ack?.({ ok: false, error: `당첨 인원(${count}명)은 추첨 대상(${eligible.length}명)보다 적어야 합니다.` });

        const seed = randomInt(0, 2 ** 32 - 1);
        const entrants = eligible.map(({ key, name }) => ({ key, name }));
        const { order, keyStep: firstStep, endStep } = runRace(seed, entrants.length, count, mode);
        const startAt = Date.now() + LEAD_MS;
        const revealAt = startAt + timeline(firstStep, endStep, fastRate(mode, firstStep)).totalMs + HOLD_MS;
        draw = {
          round: draw.round + 1,
          status: 'rolling',
          prize: prizeName || '경품 추첨',
          prizeId: prize?.id ?? null,
          count,
          mode,
          seed,
          entrants,
          startAt,
          firstStep,
          endStep,
          revealAt,
          winners: order.map((index) => ({ ...entrants[index], index })),
          camera: { focus: null, seq: 0 },
        };
        clearTimeout(revealTimer);
        revealTimer = setTimeout(reveal, revealAt - Date.now());
        ack?.({ ok: true });
        changed();
      });

      // 공용 보드 카메라: 특정 구슬 따라가기(번호) 또는 자동(null)
      ctx.onAdmin(socket, 'draw:camera', (index) => {
        if (draw.status === 'idle') return;
        if (index !== null && !(Number.isInteger(index) && index >= 0 && index < draw.entrants.length)) return;
        draw.camera = { focus: index, seq: (draw.camera?.seq ?? 0) + 1 };
        changed();
      });

      // 연출을 건너뛰고 바로 발표
      ctx.onAdmin(socket, 'draw:skip', () => reveal());

      // 추첨 화면 닫기 (대기로)
      ctx.onAdmin(socket, 'draw:close', () => {
        if (draw.status === 'rolling') return;
        draw = { round: draw.round, status: 'idle' };
        changed();
      });

      // 당첨 기록 삭제 (당첨 취소: 다시 추첨 대상이 된다)
      ctx.onAdmin(socket, 'draw:unwin', (historyId, key) => {
        const h = history.find((x) => x.id === historyId);
        if (!h) return;
        h.winners = h.winners.filter((w) => w.key !== key);
        if (!h.winners.length) history = history.filter((x) => x !== h);
        changed();
      });

      ctx.onAdmin(socket, 'draw:clearHistory', () => {
        history = [];
        changed();
      });
    },
  };

  return game;
}

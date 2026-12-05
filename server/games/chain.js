// 그림 릴레이: 팀 안에서 스케치북을 돌리며 '제시어 → 그림 → 글 → 그림 → …'으로 이어 전달한다.
// - 시작하면 접속해 있는 참가자를 팀별로 묶고(2명 이상인 팀만), 팀원마다 스케치북 1권과 제시어 1개를 준다.
// - 차례(step)마다 모든 스케치북이 팀 안에서 다음 사람에게 넘어간다. 짝수 차례(0, 2, …)는 그리기, 홀수 차례는 글로 적기.
//   차례 0: 내 제시어를 그린다 / 차례 1: 앞사람 그림을 보고 무엇인지 적는다 / 차례 2: 앞사람 글을 그린다 …
// - 팀의 차례 수 = min(팀원 수, 진행자가 정한 최대 차례). 모두 '다 했어요'를 누르거나 시간이 끝나면 다음 차례로 넘어간다.
//   시간이 끝나면 그때까지 그린 그림·적은 글(임시 저장)이 그대로 넘어간다.
// - 끝나면 공개: 진행자가 스케치북을 한 장씩 넘기며 보드와 폰에 보여 준다. 마지막 글이 제시어와 같으면 '전달 성공'
//   (띄어쓰기·대소문자 무시, 진행자가 바꿀 수 있음). 성공한 스케치북 수 × 배점을 팀 점수로 일괄 반영할 수 있다(points.js).
// 그림은 상태(view)에 넣지 않고, 필요한 기기만 chain:task·chain:page로 받아 간다(모든 기기에 그림을 반복해 보내지 않도록).
// 진행 중인 판은 저장하지 않는다(재시작하면 초기화). 시간·차례 설정만 저장한다.
import { loadWords } from './sketch.js';
import { BOOT } from './points.js';

const DRAW_SECONDS = [30, 45, 60, 90, 120];
const WRITE_SECONDS = [15, 20, 25, 30, 45, 60];
const MIN_STEPS = 2;
const MAX_STEPS = 10;
const MAX_TEXT = 30;
const MAX_STROKES = 600;
const MAX_POINTS = 30000; // 그림 한 장 전체 좌표 수(x, y 합계) 상한
const W = 800;
const H = 600;
const COLORS = 7;
const WIDTHS = 3;
const GRACE_MS = 1500; // 시간이 끝난 뒤 마지막 임시 저장을 기다리는 시간
const ADD_MS = 15000;
const NO_TEAM = '팀 없음';
const FALLBACK_WORDS = ['고양이', '눈사람', '자전거', '피아노', '우산', '케이크', '비행기', '산타클로스', '선풍기', '해바라기', '치킨', '롤러코스터'];

const cleanText = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, MAX_TEXT) : '');
const answerKey = (v) => (v ?? '').replace(/\s/g, '').toLowerCase();
const kindOf = (step) => (step % 2 === 0 ? 'draw' : 'write');

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** 받은 그림 검사: [{ c, w, pts: [x, y, …] }]. 좌표는 그림판 안으로 자르고, 너무 크면 null */
function cleanStrokes(input) {
  if (!Array.isArray(input) || input.length > MAX_STROKES) return null;
  let total = 0;
  const out = [];
  for (const s of input) {
    if (!s || !Number.isInteger(s.c) || s.c < 0 || s.c >= COLORS || !Number.isInteger(s.w) || s.w < 0 || s.w >= WIDTHS) return null;
    if (!Array.isArray(s.pts) || s.pts.length < 2 || s.pts.length % 2) return null;
    total += s.pts.length;
    if (total > MAX_POINTS) return null;
    const pts = s.pts.map((v, i) => Math.round(Math.min(i % 2 ? H : W, Math.max(0, Number(v) || 0))));
    out.push({ c: s.c, w: s.w, pts });
  }
  return out;
}

export function createChain(ctx, { wordsFile }) {
  const settings = { drawSec: 60, writeSec: 25, maxSteps: 6 };
  const state = { status: 'idle', round: 0, step: 0, steps: 0, deadline: null, reveal: { book: 0, page: 0 } };
  let teams = []; // [{ name, members: [clientId], steps }]
  let books = []; // [{ no, team, owner, word, pages: [{ kind, by, text, strokes, done }], success }]
  let timer = null;

  const teamOf = (name) => teams.find((t) => t.name === name);
  const holderAt = (book, step) => {
    const t = teamOf(book.team);
    const i = t.members.indexOf(book.owner);
    return t.members[(i + step) % t.members.length];
  };
  /** 이번 차례에 이 사람이 맡은 스케치북 */
  const bookOf = (clientId) => (state.status === 'play' ? books.find((b) => b.pages[state.step] && b.pages[state.step].by === clientId) : null);
  const activeBooks = () => books.filter((b) => b.pages[state.step]);

  const pickWords = (n) => {
    const words = shuffle(loadWords(wordsFile));
    const pool = words.length >= n ? words : [...words, ...shuffle(FALLBACK_WORDS.filter((w) => !words.includes(w)))];
    return Array.from({ length: n }, (_, i) => pool[i % pool.length]);
  };

  /** 지금 접속해 있는 참가 대상자를 팀별로 묶는다 (진행자 미리보기·시작에 씀) */
  function formTeams() {
    const byTeam = new Map();
    for (const socket of ctx.io.sockets.sockets.values()) {
      const { clientId, isBoard } = socket.data;
      const p = ctx.profileOf(clientId);
      if (isBoard || !p.name || !ctx.canPlay(clientId)) continue;
      const name = p.team || NO_TEAM;
      if (!byTeam.has(name)) byTeam.set(name, new Set());
      byTeam.get(name).add(clientId);
    }
    return [...byTeam].map(([name, set]) => ({ name, members: [...set] })).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  }

  const stepMs = (step) => (kindOf(step) === 'draw' ? settings.drawSec : settings.writeSec) * 1000;

  function startStep(step) {
    state.step = step;
    for (const b of books) {
      const t = teamOf(b.team);
      if (step < t.steps) b.pages[step] = { kind: kindOf(step), by: holderAt(b, step), text: '', strokes: [], done: false };
    }
    state.deadline = Date.now() + stepMs(step);
    schedule();
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(advance, Math.max(0, state.deadline - Date.now()) + GRACE_MS);
  }

  function advance() {
    clearTimeout(timer);
    timer = null;
    if (state.status !== 'play') return;
    if (state.step + 1 < state.steps) startStep(state.step + 1);
    else finish();
    ctx.broadcast(game);
  }

  function finish() {
    clearTimeout(timer);
    timer = null;
    state.status = 'reveal';
    state.deadline = null;
    state.reveal = { book: 0, page: 0 };
    for (const b of books) {
      const last = [...b.pages].reverse().find((p) => p.kind === 'write');
      b.success = !!last && answerKey(last.text) === answerKey(b.word);
    }
  }

  const allDone = () => activeBooks().every((b) => b.pages[state.step].done);

  const nameOnly = (id) => ctx.profileOf(id).name || '이름 없음';

  /** 스케치북 한 장(공개용): page 0은 제시어, 1부터 차례별 그림·글 */
  const pageOut = (b, i, withStrokes) => {
    if (i === 0) return { kind: 'word', text: b.word, by: nameOnly(b.owner) };
    const p = b.pages[i - 1];
    return { kind: p.kind, by: nameOnly(p.by), text: p.kind === 'write' ? p.text : '', strokes: withStrokes && p.kind === 'draw' ? p.strokes : undefined, empty: p.kind === 'draw' ? !p.strokes.length : !p.text };
  };
  const bookMeta = (b) => ({ no: b.no, team: b.team, owner: nameOnly(b.owner), pages: b.pages.length + 1, success: b.success });

  const game = {
    name: 'chain',

    snapshot: () => ({ settings }),
    restore(data) {
      const s = data?.settings ?? {};
      if (DRAW_SECONDS.includes(s.drawSec)) settings.drawSec = s.drawSec;
      if (WRITE_SECONDS.includes(s.writeSec)) settings.writeSec = s.writeSec;
      if (Number.isInteger(s.maxSteps) && s.maxSteps >= MIN_STEPS && s.maxSteps <= MAX_STEPS) settings.maxSteps = s.maxSteps;
    },

    view(socket) {
      const { clientId, isAdmin } = socket.data;
      const myTeam = teams.find((t) => t.members.includes(clientId));
      const view = {
        status: state.status,
        round: state.round,
        settings,
        pointRule: ctx.pointRule('chain'),
        options: { draw: DRAW_SECONDS, write: WRITE_SECONDS, minSteps: MIN_STEPS, maxSteps: MAX_STEPS },
        step: state.step,
        steps: state.steps,
        kind: state.status === 'play' ? kindOf(state.step) : null,
        deadline: state.deadline,
        // 팀별 진행: 이번 차례를 끝낸 사람 수
        teams: teams.map((t) => {
          const list = books.filter((b) => b.team === t.name && b.pages[state.step]);
          return {
            name: t.name,
            size: t.members.length,
            steps: t.steps,
            done: state.status === 'play' ? list.filter((b) => b.pages[state.step].done).length : 0,
            active: state.status === 'play' && state.step < t.steps,
          };
        }),
        me: null,
      };
      if (myTeam) {
        const book = bookOf(clientId);
        const page = book?.pages[state.step];
        view.me = {
          team: myTeam.name,
          // 이번 차례에 할 일 (팀 차례가 끝났으면 null)
          task: page ? { book: book.no, step: state.step, kind: page.kind, done: page.done, from: state.step ? nameOnly(book.pages[state.step - 1].by) : null } : null,
          finished: state.status === 'play' && state.step >= myTeam.steps,
        };
      }
      if (state.status === 'reveal') {
        const b = books[state.reveal.book];
        view.reveal = {
          current: state.reveal.book,
          page: state.reveal.page,
          total: books.length,
          book: b ? { ...bookMeta(b), shown: state.reveal.page } : null,
          // 지금까지 펼친 장의 글(그림은 chain:page로 받아 간다)
          pages: b ? Array.from({ length: state.reveal.page + 1 }, (_, i) => pageOut(b, i, false)) : [],
        };
      }
      if (isAdmin) {
        view.preview = state.status === 'idle' ? formTeams().map((t) => ({ name: t.name, size: t.members.length, names: t.members.map(nameOnly) })) : null;
        view.books = books.map((b) => ({
          ...bookMeta(b),
          word: b.word,
          lastText: [...b.pages].reverse().find((p) => p.kind === 'write')?.text ?? '',
          holder: state.status === 'play' && b.pages[state.step] ? { name: nameOnly(b.pages[state.step].by), done: b.pages[state.step].done, connected: ctx.isConnected(b.pages[state.step].by) } : null,
        }));
        view.words = loadWords(wordsFile).length;
      }
      return view;
    },

    result() {
      if (state.status !== 'reveal') return null;
      const rule = ctx.pointRule('chain');
      const rows = teams
        .map((t) => {
          const count = books.filter((b) => b.team === t.name && b.success).length;
          return { kind: 'team', key: t.name, name: t.name, parts: [{ label: '전달 성공', count, points: count * rule.success }], total: count * rule.success };
        })
        .filter((r) => r.parts[0].count > 0);
      return { id: `chain:${BOOT}:${state.round}`, title: '그림 릴레이', rows };
    },

    attach(socket) {
      const { clientId } = socket.data;

      // 이번 차례에 받은 것(제시어·앞사람 그림·앞사람 글)과 내 임시 저장
      socket.on('chain:task', (ack) => {
        const book = bookOf(clientId);
        if (!book) return ack?.({ ok: false });
        const step = state.step;
        const prev = step ? book.pages[step - 1] : null;
        const page = book.pages[step];
        ack?.({
          ok: true,
          step,
          book: book.no,
          prompt: step === 0 ? { kind: 'word', text: book.word } : prev.kind === 'draw' ? { kind: 'draw', strokes: prev.strokes } : { kind: 'write', text: prev.text },
          draft: page.kind === 'draw' ? { strokes: page.strokes } : { text: page.text },
        });
      });

      // 임시 저장 / 다 했어요. { step, strokes | text, done }
      socket.on('chain:save', (input, ack) => {
        const book = bookOf(clientId);
        if (!book || !input || input.step !== state.step) return ack?.({ ok: false, error: '지금은 저장할 수 없어요.' });
        const page = book.pages[state.step];
        if (page.kind === 'draw') {
          if (input.strokes !== undefined) {
            const strokes = cleanStrokes(input.strokes);
            if (!strokes) return ack?.({ ok: false, error: '그림이 너무 커요. 조금 지우고 다시 해 주세요.' });
            page.strokes = strokes;
          }
        } else if (input.text !== undefined) page.text = cleanText(input.text);
        const done = input.done === undefined ? page.done : !!input.done;
        if (done && page.kind === 'write' && !page.text) return ack?.({ ok: false, error: '무엇인지 적어 주세요.' });
        const changed = done !== page.done;
        page.done = done;
        ack?.({ ok: true });
        if (!changed) return;
        if (allDone()) advance();
        else ctx.broadcast(game);
      });

      // 공개 중인 스케치북의 그림 한 장
      socket.on('chain:page', (input, ack) => {
        if (state.status !== 'reveal' || !input) return ack?.({ ok: false });
        const b = books.find((x) => x.no === input.book);
        if (!b || !Number.isInteger(input.page) || input.page < 1 || input.page > b.pages.length) return ack?.({ ok: false });
        // 아직 펼치지 않은 장은 진행자만
        if (!socket.data.isAdmin && (books.indexOf(b) > state.reveal.book || (books.indexOf(b) === state.reveal.book && input.page > state.reveal.page))) return ack?.({ ok: false });
        ack?.({ ok: true, page: pageOut(b, input.page, true) });
      });

      ctx.onAdmin(socket, 'chain:settings', (input, ack) => {
        if (state.status === 'play') return ack?.({ ok: false, error: '진행 중에는 바꿀 수 없어요.' });
        const next = { ...settings, ...input };
        if (!DRAW_SECONDS.includes(next.drawSec) || !WRITE_SECONDS.includes(next.writeSec)) return ack?.({ ok: false, error: '시간 값이 올바르지 않습니다.' });
        if (!Number.isInteger(next.maxSteps) || next.maxSteps < MIN_STEPS || next.maxSteps > MAX_STEPS) return ack?.({ ok: false, error: `차례는 ${MIN_STEPS}~${MAX_STEPS} 사이로 정해 주세요.` });
        Object.assign(settings, { drawSec: next.drawSec, writeSec: next.writeSec, maxSteps: next.maxSteps });
        ack?.({ ok: true });
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'chain:start', (ack) => {
        if (state.status === 'play') return ack?.({ ok: false, error: '이미 진행 중입니다.' });
        const formed = formTeams().filter((t) => t.members.length >= 2);
        if (!formed.length) return ack?.({ ok: false, error: '팀원이 2명 이상인 팀이 있어야 시작할 수 있어요.' });
        teams = formed.map((t) => ({ name: t.name, members: shuffle(t.members), steps: Math.min(t.members.length, settings.maxSteps) }));
        const words = pickWords(teams.reduce((n, t) => n + t.members.length, 0));
        let no = 0;
        books = teams.flatMap((t) => t.members.map((owner) => ({ no: ++no, team: t.name, owner, word: words[no - 1], pages: [], success: false })));
        state.round += 1;
        state.status = 'play';
        state.steps = Math.max(...teams.map((t) => t.steps));
        startStep(0);
        ack?.({ ok: true, teams: teams.length, players: books.length });
        ctx.broadcast(game);
      });

      // 지금 다음 차례로 (안 끝낸 사람은 그때까지 그린·적은 것으로)
      ctx.onAdmin(socket, 'chain:skip', () => advance());
      ctx.onAdmin(socket, 'chain:addTime', () => {
        if (state.status !== 'play') return;
        state.deadline += ADD_MS;
        schedule();
        ctx.broadcast(game);
      });

      // 공개 넘기기: dir 1(다음 장)·-1(이전 장) / { book } 그 스케치북 처음으로
      ctx.onAdmin(socket, 'chain:reveal', (input) => {
        if (state.status !== 'reveal' || !books.length) return;
        const r = state.reveal;
        const pages = (i) => books[i].pages.length; // 마지막 장 번호
        if (input === 1) {
          if (r.page < pages(r.book)) r.page += 1;
          else if (r.book + 1 < books.length) state.reveal = { book: r.book + 1, page: 0 };
        } else if (input === -1) {
          if (r.page > 0) r.page -= 1;
          else if (r.book > 0) state.reveal = { book: r.book - 1, page: pages(r.book - 1) };
        } else if (Number.isInteger(input?.book) && input.book >= 0 && input.book < books.length) {
          state.reveal = { book: input.book, page: input.all ? pages(input.book) : 0 };
        } else return;
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'chain:judge', (no, success) => {
        const b = books.find((x) => x.no === no);
        if (state.status !== 'reveal' || !b) return;
        b.success = !!success;
        ctx.broadcast(game);
      });

      // 끝내기: 진행 중이면 바로 공개로 / 공개 중이면 대기로 (결과·반영 기록은 남지 않음)
      ctx.onAdmin(socket, 'chain:finish', () => {
        if (state.status !== 'play') return;
        finish();
        ctx.broadcast(game);
      });
      ctx.onAdmin(socket, 'chain:reset', () => {
        clearTimeout(timer);
        timer = null;
        teams = [];
        books = [];
        Object.assign(state, { status: 'idle', step: 0, steps: 0, deadline: null, reveal: { book: 0, page: 0 } });
        ctx.broadcast(game);
      });
    },
  };
  return game;
}

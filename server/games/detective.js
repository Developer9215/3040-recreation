// 명탐정 게임 '진짜? 가짜!'
// 참가 자리 중 가짜로 정한 자리에만 다른 음악(음악 모드) 또는 다른 단어(단어 모드)를 보낸다.
// 누가 가짜인지는 진행자만 알고, 각 참가자는 자기에게 온 것만 받는다.

import { readdirSync } from 'node:fs';
import path from 'node:path';

const LEAD_MS = 2000; // 재생 명령 후 실제 시작까지의 여유 (모든 기기에 명령이 도착할 시간)
const RESUME_LEAD_MS = 1200; // 일시정지 후 다시 재생할 때의 여유
const MIN_SEATS = 3;
const MAX_SEATS = 16;
const MAX_WORD = 20;
const AUDIO_EXT = new Set(['.mp3', '.m4a', '.aac', '.ogg', '.wav']);
// 참가자에게 보여 줄 곡 이름: 확장자와 앞 번호("1. ", "02 - ", "3)" 등)를 뺀다. "2002년", "99 Problems"처럼 숫자 뒤에 기호가 없는 제목은 그대로 둔다.
export const trackLabel = (file) => path.parse(file).name.replace(/^\d+\s*[.)\-_]\s*/, '') || path.parse(file).name;
const word = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, MAX_WORD) : '');

/** public/sounds/tracks 폴더의 음원 목록. 파일을 넣고 서버를 재시작하지 않아도 반영된다. */
export function listTracks(dir) {
  try {
    return readdirSync(dir)
      .filter((f) => AUDIO_EXT.has(path.extname(f).toLowerCase()))
      .sort((a, b) => a.localeCompare(b, 'ko'))
      .map((file) => ({ file, title: path.parse(file).name }));
  } catch {
    return [];
  }
}

export function createDetective(ctx, { tracksDir }) {
  const settings = {
    mode: 'music', // music | word
    seatCount: 4,
    fakeCount: 1,
    fakeSeats: [1],
    realTrack: null, // 파일 이름
    fakeTrack: null,
    realWord: '',
    fakeWord: '',
  };
  // status: idle(준비) | live(진행 중) | revealed(정답 공개)
  // live 중에는 설정을 바꿀 수 없고, 시작 시점의 설정이 round에 고정된다.
  // 음악 모드의 live에는 재생/일시정지 상태가 있다: 처음 한 번 들려준 뒤 멈췄다가, 맞히는 쪽 요청에 따라 다시 들려줄 수 있다.
  let status = 'idle';
  let round = null; // { mode, fakeSeats, real, fake, playing, startAt, offset(초: startAt 시점의 곡 위치) }
  const seats = new Map(); // 자리 번호 -> { clientId, ready(오디오 연결), loaded(미리 받은 음원 주소) }

  const seatNumbers = () => Array.from({ length: settings.seatCount }, (_, i) => i + 1);
  const seatOf = (clientId) => [...seats].find(([, s]) => s.clientId === clientId)?.[0] ?? null;
  const trackUrl = (file) => `/sounds/tracks/${encodeURIComponent(file)}`;
  const hasTrack = (file) => listTracks(tracksDir).some((t) => t.file === file);

  // 각 자리에 보낼 내용. 음악은 미리 받아 둘 수 있도록 준비 단계에서도 보낸다.
  const musicFor = (seat, fakeSeats, real, fake) => {
    const file = fakeSeats.includes(seat) ? fake : real;
    return file ? trackUrl(file) : null;
  };

  const game = {
    name: 'detective',

    view(socket) {
      const { clientId, isAdmin } = socket.data;
      const mySeat = seatOf(clientId);
      const live = status === 'live';

      const view = {
        status,
        mode: round?.mode ?? settings.mode,
        seatCount: settings.seatCount,
        fakeCount: settings.fakeCount,
        startAt: live && round.mode === 'music' && round.playing ? round.startAt : null,
        offset: live && round.mode === 'music' ? round.offset : 0,
        playing: live && round.mode === 'music' && round.playing,
        seats: seatNumbers().map((seat) => {
          const s = seats.get(seat);
          return {
            seat,
            taken: !!s,
            name: s ? ctx.nameOf(s.clientId) : null,
            connected: s ? ctx.isConnected(s.clientId) : false,
          };
        }),
        mySeat,
        myTrack: null,
        myWord: null,
        reveal: null,
      };

      if (mySeat) {
        if ((round?.mode ?? settings.mode) === 'music') {
          view.myTrack =
            status === 'idle'
              ? musicFor(mySeat, settings.fakeSeats, settings.realTrack, settings.fakeTrack)
              : musicFor(mySeat, round.fakeSeats, round.real, round.fake);
        } else if (status !== 'idle') {
          view.myWord = round.fakeSeats.includes(mySeat) ? round.fake : round.real;
        }
      }

      if (status === 'revealed') {
        const label = (v) => (round.mode === 'music' ? trackLabel(v) : v);
        view.reveal = {
          fakes: round.fakeSeats.map((seat) => ({
            seat,
            name: seats.has(seat) ? ctx.nameOf(seats.get(seat).clientId) : null,
          })),
          real: label(round.real),
          fake: label(round.fake),
        };
      }

      if (isAdmin) {
        Object.assign(view, settings); // 진행자 화면의 설정 값 (진행 중인 라운드는 view.round)
        view.tracks = listTracks(tracksDir).map((t) => ({ ...t, url: trackUrl(t.file) }));
        view.round = round && { ...round };
        view.seats = view.seats.map((s) => {
          const seat = seats.get(s.seat);
          // 지금 이 자리가 받아 두어야 할 음원
          const expected = round
            ? round.mode === 'music' && musicFor(s.seat, round.fakeSeats, round.real, round.fake)
            : settings.mode === 'music' && musicFor(s.seat, settings.fakeSeats, settings.realTrack, settings.fakeTrack);
          return {
            ...s,
            ready: !!seat?.ready,
            loaded: !!seat && !!expected && seat.loaded === expected,
          };
        });
      }
      return view;
    },

    attach(socket) {
      const { clientId } = socket.data;

      socket.on('detective:seat', (seat, ack) => {
        if (seat !== null && !seatNumbers().includes(seat)) return ack?.({ ok: false, error: '없는 자리입니다.' });
        if (seat !== null && !ctx.canPlay(clientId)) return ack?.({ ok: false, error: '이번 게임 참가 팀이 아닙니다. 응원해 주세요!' });
        const occupant = seat && seats.get(seat);
        if (occupant && occupant.clientId !== clientId && ctx.isConnected(occupant.clientId)) {
          return ack?.({ ok: false, error: `${seat}번 자리는 이미 다른 사람이 선택했습니다.` });
        }
        const prev = seatOf(clientId);
        if (prev) seats.delete(prev);
        if (seat) seats.set(seat, { clientId, ready: false, loaded: null });
        ack?.({ ok: true });
        ctx.broadcast(game);
      });

      // 오디오 연결(터치로 재생 허용) 완료
      socket.on('detective:ready', () => {
        const seat = seatOf(clientId);
        if (!seat) return;
        seats.get(seat).ready = true;
        ctx.broadcast(game);
      });

      // 배정된 음원을 다 받아 둠
      socket.on('detective:loaded', (url) => {
        const seat = seatOf(clientId);
        if (!seat || typeof url !== 'string') return;
        seats.get(seat).loaded = url;
        ctx.broadcast(game);
      });

      // 설정 변경 (준비 단계에서만). 바꿀 항목만 보내면 된다.
      ctx.onAdmin(socket, 'detective:config', (input) => {
        if (status !== 'idle' || !input || typeof input !== 'object') return;
        if (input.mode === 'music' || input.mode === 'word') settings.mode = input.mode;
        if (Number.isInteger(input.seatCount) && input.seatCount >= MIN_SEATS && input.seatCount <= MAX_SEATS) {
          settings.seatCount = input.seatCount;
          for (const seat of seats.keys()) if (seat > settings.seatCount) seats.delete(seat);
          settings.fakeCount = Math.min(settings.fakeCount, settings.seatCount - 1);
        }
        if (Number.isInteger(input.fakeCount) && input.fakeCount >= 1 && input.fakeCount < settings.seatCount) {
          settings.fakeCount = input.fakeCount;
        }
        settings.fakeSeats = settings.fakeSeats.filter((s) => s <= settings.seatCount).slice(-settings.fakeCount);
        for (const key of ['realTrack', 'fakeTrack']) {
          if (input[key] === null || (typeof input[key] === 'string' && hasTrack(input[key]))) settings[key] = input[key];
        }
        for (const key of ['realWord', 'fakeWord']) {
          if (typeof input[key] === 'string') settings[key] = word(input[key]);
        }
        ctx.broadcast(game);
      });

      // 가짜 자리 선택/해제. 가짜 인원이 이미 다 찼으면 가장 먼저 고른 자리를 빼고 새로 넣는다.
      ctx.onAdmin(socket, 'detective:toggleFake', (seat) => {
        if (status !== 'idle' || !seatNumbers().includes(seat)) return;
        if (settings.fakeSeats.includes(seat)) {
          settings.fakeSeats = settings.fakeSeats.filter((s) => s !== seat);
        } else {
          settings.fakeSeats = [...settings.fakeSeats, seat].slice(-settings.fakeCount);
        }
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'detective:randomFakes', () => {
        if (status !== 'idle') return;
        const pool = seatNumbers();
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        settings.fakeSeats = pool.slice(0, settings.fakeCount).sort((a, b) => a - b);
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'detective:start', (ack) => {
        const { mode, fakeSeats, fakeCount } = settings;
        if (status === 'revealed') return ack?.({ ok: false, error: '정답 공개 중입니다. 먼저 [준비로 돌아가기]를 눌러 주세요.' });
        if (fakeSeats.length !== fakeCount) return ack?.({ ok: false, error: `가짜 자리를 ${fakeCount}개 골라 주세요.` });
        const [real, fake] = mode === 'music' ? [settings.realTrack, settings.fakeTrack] : [settings.realWord, settings.fakeWord];
        if (!real || !fake) return ack?.({ ok: false, error: mode === 'music' ? '진짜 곡과 가짜 곡을 골라 주세요.' : '진짜 단어와 가짜 단어를 입력해 주세요.' });
        if (real === fake) return ack?.({ ok: false, error: '진짜와 가짜가 같습니다.' });
        // 음악 모드에서 다시 누르면 처음부터 다시 재생한다.
        round = { mode, fakeSeats: [...fakeSeats], real, fake, playing: mode === 'music', startAt: Date.now() + LEAD_MS, offset: 0 };
        status = 'live';
        ack?.({ ok: true });
        ctx.broadcast(game);
      });

      // 일시정지: 모든 기기가 같은 위치에서 멈춘다
      ctx.onAdmin(socket, 'detective:pause', () => {
        if (status !== 'live' || round.mode !== 'music' || !round.playing) return;
        round.offset += Math.max(0, Date.now() - round.startAt) / 1000; // 재생 시작 전(대기 중)에 멈추면 위치 그대로
        round.playing = false;
        ctx.broadcast(game);
      });

      // 다시 재생: fromStart면 처음부터, 아니면 멈춘 위치부터 모든 기기가 동시에
      ctx.onAdmin(socket, 'detective:play', (fromStart) => {
        if (status !== 'live' || round.mode !== 'music') return;
        if (round.playing) round.offset += Math.max(0, Date.now() - round.startAt) / 1000; // 재생 시작 전(대기 중)에 멈추면 위치 그대로
        if (fromStart === true) round.offset = 0;
        round.playing = true;
        round.startAt = Date.now() + RESUME_LEAD_MS;
        ctx.broadcast(game);
      });

      // 정답 공개: 재생 중이든 멈춘 상태든 가능 (공개하면 음악은 멈춘다)
      ctx.onAdmin(socket, 'detective:reveal', () => {
        if (status !== 'live') return;
        if (round.playing) round.offset += Math.max(0, Date.now() - round.startAt) / 1000; // 재생 시작 전(대기 중)에 멈추면 위치 그대로
        round.playing = false;
        status = 'revealed';
        ctx.broadcast(game);
      });

      // 정지 / 준비로 돌아가기
      ctx.onAdmin(socket, 'detective:stop', () => {
        status = 'idle';
        round = null;
        ctx.broadcast(game);
      });

      // 특정 자리만 비우기 (기기 오류 등으로 다시 선택해야 할 때)
      ctx.onAdmin(socket, 'detective:clearSeat', (seat) => {
        if (!seats.delete(seat)) return;
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'detective:clearSeats', () => {
        seats.clear();
        ctx.broadcast(game);
      });
    },

    onDisconnect(socket) {
      // 오디오 연결은 페이지 단위라, 접속이 끊기면 다시 연결하고 음원도 다시 받아야 한다.
      const { clientId } = socket.data;
      const seat = seatOf(clientId);
      if (seat && !ctx.isConnected(clientId)) Object.assign(seats.get(seat), { ready: false, loaded: null });
    },
  };

  return game;
}

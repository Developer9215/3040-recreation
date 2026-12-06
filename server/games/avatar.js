// 얼굴 아바타: 참가자가 폰으로 찍은 얼굴을 졸라맨 머리에 붙여 보드·결과 화면에 보여 준다.
// 사진은 서버 메모리에만 둔다(저장 파일·진행자 백업에 넣지 않음). 서버가 재시작되면
// 참가자 폰에 보관한 사진을 다시 받는다. 삭제 회차(epoch)가 바뀌면 폰도 보관본을 지운다.
// clientId는 참가자 인증 역할이라 화면·이미지 주소에는 무작위 공개 id(aid)만 쓴다.
import { createHash, randomBytes } from 'node:crypto';

export const MAX_AVATAR_BYTES = 30 * 1024;
const PREFIX = 'data:image/jpeg;base64,';
const SKINS = ['none', 'santa'];
const THEMES = ['christmas', 'basic'];

const newId = () => randomBytes(6).toString('hex');

export function createAvatar(ctx) {
  const avatars = new Map(); // clientId -> { aid, v, skin, buf }
  const byAid = new Map(); // aid -> clientId
  const blocked = new Set(); // 진행자가 지운 사람: 자동 재등록 거부 (본인이 새로 찍으면 해제)
  let theme = 'christmas';
  let epoch = '0';

  const drop = (clientId) => {
    const a = avatars.get(clientId);
    if (!a) return false;
    avatars.delete(clientId);
    byAid.delete(a.aid);
    return true;
  };

  /** dataURL → JPEG Buffer. 형식이 틀리면 null */
  const decode = (data) => {
    if (typeof data !== 'string' || !data.startsWith(PREFIX)) return null;
    if (data.length > PREFIX.length + Math.ceil((MAX_AVATAR_BYTES * 4) / 3) + 4) return null;
    const buf = Buffer.from(data.slice(PREFIX.length), 'base64');
    if (buf.length < 100 || buf.length > MAX_AVATAR_BYTES) return null;
    if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return null;
    return buf;
  };

  const game = {
    name: 'avatar',

    // 사진은 저장하지 않는다. 테마와 삭제 회차만 저장/백업한다.
    snapshot: () => ({ theme, epoch }),
    restore(data) {
      if (THEMES.includes(data.theme)) theme = data.theme;
      if (typeof data.epoch === 'string' && data.epoch.length <= 32) epoch = data.epoch;
    },

    view(socket) {
      const { clientId, isAdmin } = socket.data;
      const people = [];
      for (const [id, { name, team }] of ctx.profiles) {
        if (!name) continue;
        const a = avatars.get(id);
        people.push(a ? { aid: a.aid, v: a.v, skin: a.skin, name, team } : { name, team });
      }
      const mine = avatars.get(clientId);
      const named = !!ctx.profileOf(clientId).name;
      const me = mine ? { has: true, named, aid: mine.aid, v: mine.v, skin: mine.skin } : { has: false, named };
      const view = { theme, epoch, me, people };
      if (isAdmin) view.count = avatars.size;
      return view;
    },

    /** 결과 화면용 얼굴 정보 (clientId 없음). 사진이 없으면 이름·팀만 → 화면에서 만화 얼굴 */
    face(clientId) {
      const { name, team } = ctx.profileOf(clientId);
      const a = avatars.get(clientId);
      return a ? { name, team, aid: a.aid, v: a.v, skin: a.skin } : { name, team };
    },

    /** HTTP 이미지 제공용 */
    image(aid) {
      const a = avatars.get(byAid.get(aid));
      return a ? { buf: a.buf, v: a.v } : null;
    },

    /** 참가자 목록에서 삭제될 때 (score.js) */
    remove(clientId) {
      blocked.delete(clientId);
      return drop(clientId);
    },

    attach(socket) {
      const { clientId } = socket.data;

      socket.on('avatar:set', (payload, ack) => {
        if (socket.data.isBoard) return ack?.({ ok: false, error: '보드 화면에서는 등록할 수 없어요.' });
        if (!ctx.profileOf(clientId).name) return ack?.({ ok: false, error: '이름을 먼저 입력해 주세요.' });
        const { data, skin, auto } = payload ?? {};
        if (auto && blocked.has(clientId)) return ack?.({ ok: false, wipe: true });
        const buf = decode(data);
        if (!buf) return ack?.({ ok: false, error: '사진을 등록하지 못했어요. 다시 찍어 주세요.' });
        const v = createHash('sha1').update(buf).digest('hex').slice(0, 10);
        const prev = avatars.get(clientId);
        const aid = prev?.aid ?? newId();
        avatars.set(clientId, { aid, v, skin: SKINS.includes(skin) ? skin : 'none', buf });
        byAid.set(aid, clientId);
        blocked.delete(clientId);
        ack?.({ ok: true, epoch });
        ctx.broadcastAll(); // 결과 화면의 얼굴도 바뀐다
      });

      socket.on('avatar:skin', (skin, ack) => {
        const a = avatars.get(clientId);
        if (!a || !SKINS.includes(skin)) return ack?.({ ok: false });
        a.skin = skin;
        ack?.({ ok: true });
        ctx.broadcastAll(); // 결과 화면의 얼굴도 바뀐다
      });

      socket.on('avatar:clear', (ack) => {
        drop(clientId);
        ack?.({ ok: true });
        ctx.broadcastAll(); // 결과 화면의 얼굴도 바뀐다
      });

      ctx.onAdmin(socket, 'avatar:theme', (value) => {
        if (!THEMES.includes(value)) return;
        theme = value;
        ctx.broadcast(game);
      });

      // 부적절한 사진 등 한 사람 사진만 삭제
      ctx.onAdmin(socket, 'avatar:remove', (aid) => {
        const id = byAid.get(aid);
        if (!id || !drop(id)) return;
        blocked.add(id);
        ctx.toClient(id).emit('avatar:wipe');
        ctx.broadcastAll();
      });

      // 행사 종료: 전체 삭제. 회차를 바꿔 지금 꺼져 있는 폰도 다음 접속 때 보관본을 지우게 한다.
      ctx.onAdmin(socket, 'avatar:clearAll', (ack) => {
        const removed = avatars.size;
        avatars.clear();
        byAid.clear();
        blocked.clear();
        epoch = newId();
        ctx.io.emit('avatar:wipe');
        ack?.({ ok: true, removed });
        ctx.broadcastAll();
      });
    },
  };
  return game;
}

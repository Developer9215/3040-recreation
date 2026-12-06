// 진행자: 얼굴 아바타 관리 (테마, 사진 한 장씩 삭제, 전체 삭제)
import { socket, useStore } from '../../lib/socket.js';
import { alertDialog, confirmDialog } from '../../components/Dialog.jsx';
import { FaceHead } from '../../components/Avatar.jsx';

export default function AvatarAdmin() {
  const avatar = useStore('avatar');
  if (!avatar) return null;
  const withPhoto = avatar.people.filter((p) => p.aid);

  const removeOne = async (p) => {
    const ok = await confirmDialog(`${p.name} 님의 얼굴 사진을 지울까요? (본인은 다시 찍을 수 있어요)`, { title: '사진 삭제', ok: '삭제', danger: true });
    if (ok) socket.emit('avatar:remove', p.aid);
  };
  const clearAll = async () => {
    const ok = await confirmDialog('모든 참가자의 얼굴 사진을 지웁니다. 참가자 폰에 보관된 사진도 함께 지워져요. 행사가 끝난 뒤에 눌러 주세요.', {
      title: '얼굴 사진 전체 삭제',
      ok: '전체 삭제',
      danger: true,
    });
    if (!ok) return;
    const res = await socket.timeout(5000).emitWithAck('avatar:clearAll').catch(() => null);
    await alertDialog(res?.ok ? `사진 ${res.removed}장을 지웠습니다.` : '서버 응답이 없습니다. 다시 시도해 주세요.');
  };

  return (
    <section className="card flex flex-col gap-3">
      <h2 className="font-bold">
        📸 얼굴 아바타 <span className="text-sm font-normal text-slate-400">(사진 {avatar.count ?? withPhoto.length}장 / 참가자 {avatar.people.length}명)</span>
      </h2>
      <div className="flex gap-2">
        {[
          ['christmas', '🎅 크리스마스'],
          ['basic', '기본 졸라맨'],
        ].map(([id, label]) => (
          <button
            key={id}
            className={`flex-1 rounded-xl px-3 py-2 font-bold ${avatar.theme === id ? 'bg-amber-400 text-slate-900' : 'bg-slate-700 text-slate-300'}`}
            onClick={() => socket.emit('avatar:theme', id)}
          >
            {label}
          </button>
        ))}
      </div>
      {withPhoto.length > 0 ? (
        <ul className="grid grid-cols-4 gap-2">
          {withPhoto.map((p) => (
            <li key={p.aid} className="flex flex-col items-center gap-1 rounded-xl bg-slate-900 p-2">
              <FaceHead person={p} theme={avatar.theme} size={52} />
              <span className="w-full truncate text-center text-xs">{p.name}</span>
              <button className="text-xs text-rose-400 underline" onClick={() => removeOne(p)}>
                사진 삭제
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-400">아직 얼굴을 등록한 사람이 없습니다. 참가자 홈 화면의 [📸 찍기]로 등록해요.</p>
      )}
      <p className="text-xs text-slate-400">사진은 서버 메모리와 본인 폰에만 있고, 서버 저장 파일·진행자 백업에는 들어가지 않습니다.</p>
      <button className="btn-danger" onClick={clearAll} disabled={!withPhoto.length}>
        🗑 얼굴 사진 전체 삭제 (행사 종료 후)
      </button>
    </section>
  );
}

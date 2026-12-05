// 앱 안 팝업 (브라우저 기본 confirm·prompt·alert 대신).
// 아무 곳에서나 await confirmDialog('…') 처럼 부르고, 화면에는 App에 한 번 둔 <DialogHost />가 그린다.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

let seq = 0;
let current = null; // { kind, title, message, okLabel, cancelLabel, danger, value, resolve }
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function open(dialog) {
  current?.resolve(current.kind === 'prompt' ? null : false); // 열려 있던 팝업은 취소로 닫는다
  return new Promise((resolve) => {
    current = { ...dialog, resolve, id: ++seq };
    emit();
  });
}

function close(result) {
  const d = current;
  current = null;
  emit();
  d?.resolve(result);
}

/** 확인/취소. 확인이면 true */
export const confirmDialog = (message, { title, ok = '확인', cancel = '취소', danger = false } = {}) =>
  open({ kind: 'confirm', title, message, okLabel: ok, cancelLabel: cancel, danger });

/** 글 입력. 취소하면 null */
export const promptDialog = (message, value = '', { title, ok = '확인', cancel = '취소', placeholder = '', inputMode } = {}) =>
  open({ kind: 'prompt', title, message, value: String(value ?? ''), okLabel: ok, cancelLabel: cancel, placeholder, inputMode });

/** 안내 (확인 버튼만) */
export const alertDialog = (message, { title, ok = '확인' } = {}) => open({ kind: 'alert', title, message, okLabel: ok });

export function DialogHost() {
  const d = useSyncExternalStore(subscribe, () => current);
  if (!d) return null;
  return <Dialog key={d.id} d={d} />;
}

function Dialog({ d }) {
  const [value, setValue] = useState(d.value ?? '');
  const inputRef = useRef(null);
  const cancelResult = d.kind === 'prompt' ? null : false;
  const okResult = () => (d.kind === 'prompt' ? value : true);

  useEffect(() => {
    if (d.kind === 'prompt') inputRef.current?.select();
    const onKey = (e) => e.key === 'Escape' && close(cancelResult);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [d.kind, cancelResult]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center" onClick={() => close(cancelResult)}>
      <form
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm animate-[pop-in_0.2s_ease-out] rounded-3xl bg-slate-800 p-5 shadow-2xl ring-1 ring-white/10"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          close(okResult());
        }}
      >
        {d.title && <h2 className="mb-2 text-lg font-black">{d.title}</h2>}
        <p className="whitespace-pre-line text-slate-200">{d.message}</p>
        {d.kind === 'prompt' && (
          <input
            ref={inputRef}
            className="input mt-3"
            value={value}
            placeholder={d.placeholder}
            inputMode={d.inputMode}
            onChange={(e) => setValue(e.target.value)}
          />
        )}
        <div className="mt-5 flex gap-2">
          {d.kind !== 'alert' && (
            <button type="button" className="btn-ghost flex-1" onClick={() => close(cancelResult)}>
              {d.cancelLabel}
            </button>
          )}
          <button type="submit" autoFocus={d.kind !== 'prompt'} className={`flex-1 ${d.danger ? 'btn-danger' : 'btn-primary'}`}>
            {d.okLabel}
          </button>
        </div>
      </form>
    </div>
  );
}

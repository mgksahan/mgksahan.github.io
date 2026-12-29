import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// A dialog: centered card on desktop (lg), bottom sheet on phones. Esc or a tap on the backdrop closes it.
// Its height limit is a share of the backdrop, not vh/dvh: those are 0 inside the Android app's web view, which left only the dimmed page.
export function Modal({ title, onClose, children }: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close.current(); } };
    document.addEventListener('keydown', esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const was = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = prev; was?.focus?.(); };
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end lg:items-center justify-center bg-black/65 backdrop-blur-[3px]"
      onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} role="dialog" aria-modal="true" tabIndex={-1}
        className="w-full lg:max-w-[560px] max-h-[90%] overflow-y-auto rounded-t-2xl lg:rounded-2xl border border-white/[0.08] bg-[var(--raise,#121316)] bg-gradient-to-b from-white/[0.05] to-white/[0.01] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_30px_60px_-20px_var(--shade,rgba(0,0,0,0.8))] outline-none text-zinc-200"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="lg:hidden mx-auto mt-2 h-1 w-10 rounded-full bg-white/20" aria-hidden />
        <div className="flex items-center gap-2 px-4 pt-3 pb-1">
          <h2 className="flex-1 min-w-0 text-[15px] font-semibold text-white truncate" style={{ margin: 0, fontSize: 15, lineHeight: 1.3, letterSpacing: 'normal', maxWidth: 'none' }}>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-zinc-400! hover:text-white! hover:bg-white/[0.06] transition-colors"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

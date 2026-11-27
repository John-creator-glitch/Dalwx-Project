import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Check, AlertCircle } from 'lucide-react';

type Kind = 'ok' | 'error';
const ToastCtx = createContext<(msg: string, kind?: Kind) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ msg: string; kind: Kind } | null>(null);
  const timer = useRef<number>();
  const show = useCallback((msg: string, kind: Kind = 'ok') => {
    setT({ msg, kind });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setT(null), 3200);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div aria-live="polite">
        {t && <div className={`toast toast-${t.kind}`}>{t.kind === 'ok' ? <Check size={16} /> : <AlertCircle size={16} />}{t.msg}</div>}
      </div>
    </ToastCtx.Provider>
  );
}

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle, FilePenLine, Trash2, Info } from 'lucide-react';

const DIALOG_ICONS = {
  warning: AlertTriangle,
  help: HelpCircle,
  edit_note: FilePenLine,
  delete: Trash2,
  info: Info,
};

const DialogContext = createContext(null);

export const DialogProvider = ({ children }) => {
  const [modal, setModal] = useState(null);
  const [inputValue, setInputValue] = useState('');
  const [inputError, setInputError] = useState('');
  const resolverRef = useRef(null);

  const closeWith = useCallback((result) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setModal(null);
    setInputError('');
    if (resolve) resolve(result);
  }, []);

  const confirm = useCallback((options) => {
    const cfg = typeof options === 'string' ? { message: options } : options || {};
    return new Promise((resolve) => {
      if (resolverRef.current) {
        resolverRef.current(false);
      }
      resolverRef.current = resolve;
      setInputValue('');
      setInputError('');
      setModal({
        mode: 'confirm',
        title: cfg.title || 'Xác nhận thao tác',
        message: cfg.message || '',
        confirmText: cfg.confirmText || 'Xác nhận',
        cancelText: cfg.cancelText || 'Hủy',
        tone: cfg.tone || 'danger',
        icon: cfg.icon || (cfg.tone === 'primary' ? 'help' : 'warning'),
      });
    });
  }, []);

  const prompt = useCallback((options) => {
    const cfg = typeof options === 'string' ? { message: options } : options || {};
    return new Promise((resolve) => {
      if (resolverRef.current) {
        resolverRef.current(null);
      }
      resolverRef.current = resolve;
      setInputValue(cfg.defaultValue ?? '');
      setInputError('');
      setModal({
        mode: 'prompt',
        title: cfg.title || 'Nhập thông tin',
        message: cfg.message || '',
        placeholder: cfg.placeholder || 'Nhập nội dung...',
        confirmText: cfg.confirmText || 'Xác nhận',
        cancelText: cfg.cancelText || 'Hủy',
        required: cfg.required === true,
        tone: cfg.tone || 'primary',
        icon: cfg.icon || 'edit_note',
      });
    });
  }, []);

  useEffect(() => {
    if (!modal) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        closeWith(modal.mode === 'prompt' ? null : false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, closeWith]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!modal) return;
    if (modal.mode === 'prompt') {
      const trimmed = inputValue.trim();
      if (modal.required && !trimmed) {
        setInputError('Vui lòng nhập nội dung trước khi tiếp tục.');
        return;
      }
      closeWith(trimmed);
      return;
    }
    closeWith(true);
  };

  const isDanger = modal?.tone === 'danger';
  const isWarning = modal?.tone === 'warning';

  return (
    <DialogContext.Provider value={{ confirm, prompt }}>
      {children}
      {modal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="veggie-dialog-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              closeWith(modal.mode === 'prompt' ? null : false);
            }
          }}
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md rounded-2xl bg-surface-container-lowest border border-surface-container-high shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="p-6 flex items-start gap-4">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                  isDanger
                    ? 'bg-error-container text-on-error-container'
                    : isWarning
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-primary-container text-on-primary-container'
                }`}
              >
                {(() => {
                  const IconComp = DIALOG_ICONS[modal.icon] || (isDanger ? AlertTriangle : HelpCircle);
                  return <IconComp className="w-5 h-5" aria-hidden="true" />;
                })()}
              </div>
              <div className="flex-1 min-w-0">
                <h3 id="veggie-dialog-title" className="text-base font-bold text-on-surface leading-snug">
                  {modal.title}
                </h3>
                {modal.message && (
                  <p className="mt-1.5 text-sm text-on-surface-variant leading-relaxed whitespace-pre-line">
                    {modal.message}
                  </p>
                )}
              </div>
            </div>

            {modal.mode === 'prompt' && (
              <div className="px-6 pb-2">
                <textarea
                  autoFocus
                  rows={3}
                  value={inputValue}
                  onChange={(e) => {
                    setInputValue(e.target.value);
                    if (inputError) setInputError('');
                  }}
                  placeholder={modal.placeholder}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container-high text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary resize-none"
                />
                {inputError && <p className="mt-1.5 text-xs font-medium text-error">{inputError}</p>}
              </div>
            )}

            <div className="px-6 py-4 bg-surface-container-low/60 border-t border-surface-container-high/50 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => closeWith(modal.mode === 'prompt' ? null : false)}
                className="px-4 py-2 rounded-xl border border-surface-container-high bg-surface-container-lowest text-sm font-semibold text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
              >
                {modal.cancelText}
              </button>
              <button
                type="submit"
                autoFocus={modal.mode === 'confirm'}
                className={`px-4 py-2 rounded-xl text-sm font-bold shadow-xs transition-opacity hover:opacity-90 cursor-pointer ${
                  isDanger
                    ? 'bg-error text-on-error'
                    : isWarning
                      ? 'bg-amber-600 text-white'
                      : 'bg-primary text-on-primary'
                }`}
              >
                {modal.confirmText}
              </button>
            </div>
          </form>
        </div>
      )}
    </DialogContext.Provider>
  );
};

export const useDialog = () => {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    return {
      confirm: async () => false,
      prompt: async () => null,
    };
  }
  return ctx;
};

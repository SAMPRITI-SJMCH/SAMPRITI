import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';

interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'navy' | 'amber' | 'rose';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'amber',
  busy = false,
  onConfirm,
  onCancel,
  children,
}) => {
  useEffect(() => {
    if (!open || busy) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const badgeTone =
    tone === 'rose'
      ? 'bg-rose-100 text-rose-800'
      : tone === 'amber'
        ? 'bg-amber-100 text-amber-800'
        : 'bg-navy-100 text-navy-800';

  const confirmBtn =
    tone === 'rose'
      ? 'bg-rose-700 hover:bg-rose-800 text-white'
      : tone === 'amber'
        ? 'bg-amber-700 hover:bg-amber-800 text-white'
        : 'bg-navy-900 hover:bg-navy-800 text-white';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-beige-200 bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className={`mt-0.5 rounded-xl p-2 shrink-0 ${badgeTone}`}>
              {tone === 'navy' ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : (
                <AlertTriangle className="h-5 w-5" />
              )}
            </span>
            <div>
              <h3 id="confirm-modal-title" className="font-serif text-lg font-bold text-navy-900">
                {title}
              </h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">{description}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-beige-100 hover:text-navy-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {children}

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-beige-200">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="btn-secondary text-xs"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition disabled:opacity-60 ${confirmBtn}`}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

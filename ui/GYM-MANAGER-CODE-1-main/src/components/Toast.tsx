import React from 'react';
import { ToastMessage } from '../types';

interface ToastProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const Toast: React.FC<ToastProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2.5 pointer-events-none max-w-sm w-full">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          onClick={() => onDismiss(toast.id)}
          className="px-4 py-3 rounded-xl bg-inverse-surface text-inverse-on-surface shadow-2xl text-body-sm font-body-sm flex items-center justify-between gap-3 animate-in slide-in-from-bottom duration-200 pointer-events-auto cursor-pointer border border-surface-variant/20 hover:opacity-90 transition-opacity"
        >
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[20px] text-tertiary-fixed shrink-0">
              {toast.type === 'error' ? 'error' : toast.type === 'warning' ? 'warning' : 'check_circle'}
            </span>
            <div className="flex flex-col">
              {toast.title && <span className="font-bold text-xs text-surface">{toast.title}</span>}
              <span className="text-secondary-fixed-dim text-xs leading-snug">{toast.message}</span>
            </div>
          </div>
          <span className="material-symbols-outlined text-[16px] text-secondary-fixed-dim shrink-0">
            close
          </span>
        </div>
      ))}
    </div>
  );
};

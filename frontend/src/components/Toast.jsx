import React from 'react'
import { CheckCircle2, AlertCircle, Info } from 'lucide-react'

export function ToastContainer({ toasts }) {
  if (!toasts.length) return null

  return (
    <div className="toast-container" aria-live="polite">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`toast ${
            toast.type === 'success'
              ? 'toast-success'
              : toast.type === 'error'
                ? 'toast-error'
                : ''
          }`}
        >
          {toast.type === 'success' && <CheckCircle2 size={16} />}
          {toast.type === 'error' && <AlertCircle size={16} />}
          {toast.type === 'info' && <Info size={16} />}
          <span>{toast.message}</span>
        </div>
      ))}
    </div>
  )
}

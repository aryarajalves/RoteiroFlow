import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, Loader2, Rocket } from 'lucide-react'
import { useBodyScrollLock } from '../hooks/useBodyScrollLock'

const VARIANT_STYLES = {
  danger: { bg: '#fee2e2', color: '#b91c1c', btnClass: 'btn-primary', Icon: AlertTriangle },
  success: { bg: '#dcfce7', color: '#15803d', btnClass: 'btn-success', Icon: CheckCircle2 },
  info: { bg: '#dbeafe', color: '#1d4ed8', btnClass: 'btn-primary', Icon: Rocket },
}

/**
 * Pop-up centralizado obrigatório de confirmação de exclusão e transições de status.
 * - Renderiza via createPortal em document.body
 * - Não fecha ao clicar fora (backdrop)
 * - Fecha com ESC ou pelo único botão de Cancelar (sem X duplicado)
 */
export function ConfirmModal({
  isOpen,
  title = 'Confirmar exclusão',
  message,
  confirmLabel = 'Excluir',
  cancelLabel = 'Cancelar',
  variant = 'danger',
  loading = false,
  onCancel,
  onConfirm,
}) {
  useBodyScrollLock(isOpen)

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !loading) {
        onCancel()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, loading, onCancel])

  if (!isOpen) return null

  const styleMeta = VARIANT_STYLES[variant] || VARIANT_STYLES.danger
  const { Icon } = styleMeta

  return createPortal(
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-modal-title">
      <div className="modal-card modal-sm">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                background: styleMeta.bg,
                color: styleMeta.color,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon size={18} />
            </div>
            <h2 id="confirm-modal-title" className="modal-title">
              {title}
            </h2>
          </div>
        </div>
        <div className="modal-body">
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: '#334155' }}>
            {message}
          </p>
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-outline"
            onClick={onCancel}
            disabled={loading}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${styleMeta.btnClass}`}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading && <Loader2 size={15} className="spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

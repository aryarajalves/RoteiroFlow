import React, { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Link2, Loader2, RefreshCw } from 'lucide-react'
import { api } from '../api/client'
import { ModalShell } from './ModalShell'
import { formatDateTimeBR } from './StatusBadge'

export function ResetPasswordModal({
  isOpen,
  user = null,
  onClose,
  showToast,
}) {
  const [loading, setLoading] = useState(false)
  const [resetUrl, setResetUrl] = useState('')
  const [expiresAt, setExpiresAt] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  const generateLink = useCallback(async () => {
    if (!user) return
    setLoading(true)
    setError('')
    setCopied(false)
    try {
      const res = await api.generateResetPasswordLink(user.id)
      const fullUrl = `${window.location.origin}${res.reset_path}`
      setResetUrl(fullUrl)
      setExpiresAt(res.expires_at)
    } catch (err) {
      setError(err.message || 'Erro ao gerar link de redefinição.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    if (!isOpen || !user) return
    setResetUrl('')
    setExpiresAt('')
    setCopied(false)
    setError('')
    generateLink()
  }, [isOpen, user, generateLink])

  if (!user) return null

  const handleCopy = async () => {
    if (!resetUrl) return
    try {
      await navigator.clipboard.writeText(resetUrl)
      setCopied(true)
      showToast?.('Link de redefinição copiado!', 'success')
      setTimeout(() => setCopied(false), 2500)
    } catch {
      showToast?.('Não foi possível copiar automaticamente.', 'error')
    }
  }

  return (
    <ModalShell
      isOpen={isOpen}
      size="sm"
      title="Link de redefinição de senha"
      onClose={loading ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={loading}>
            Fechar
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={generateLink}
            disabled={loading}
          >
            {loading ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
            Gerar novo link
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleCopy}
            disabled={loading || !resetUrl}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'Copiado' : 'Copiar link'}
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0, marginBottom: 14, fontSize: 13.5, color: '#475569', lineHeight: 1.55 }}>
        Envie este link para <strong>{user.name}</strong> ({user.email}) redefinir a própria senha.
        Ele poderá digitar e confirmar a nova senha com segurança.
      </p>

      {error && (
        <div className="login-error" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      {loading && !resetUrl ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#64748b', padding: '14px 0' }}>
          <Loader2 size={16} className="spin" />
          Gerando link seguro...
        </div>
      ) : (
        <div className="form-group" style={{ marginBottom: 4 }}>
          <label className="form-label" htmlFor="reset-link-input">
            <Link2 size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            URL de uso único
          </label>
          <input
            id="reset-link-input"
            type="text"
            className="input"
            readOnly
            value={resetUrl}
            onFocus={(e) => e.target.select()}
            style={{ fontSize: 12.5, background: '#f8fafc', color: '#0f172a' }}
          />
          {expiresAt && (
            <small style={{ display: 'block', marginTop: 6, fontSize: 11.5, color: '#64748b' }}>
              Válido por 24 horas (expira em {formatDateTimeBR(expiresAt)}). Gerar um novo invalida o anterior.
            </small>
          )}
        </div>
      )}
    </ModalShell>
  )
}

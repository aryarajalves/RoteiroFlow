import React, { useEffect, useState } from 'react'
import { AlertTriangle, Check, Copy, Loader2 } from 'lucide-react'
import { ModalShell } from './ModalShell'

export function CreateMcpTokenModal({
  isOpen,
  availableScopes = [],
  submitting = false,
  createdToken = null,
  onClose,
  onSubmit,
  showToast,
}) {
  const [name, setName] = useState('')
  const [scopes, setScopes] = useState(['scripts:read', 'scripts:write', 'scripts:status'])
  const [expiresInDays, setExpiresInDays] = useState('')
  const [localError, setLocalError] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    if (!createdToken) {
      setName('')
      setScopes(['scripts:read', 'scripts:write', 'scripts:status'])
      setExpiresInDays('')
      setLocalError('')
      setCopied(false)
    }
  }, [isOpen, createdToken])

  const toggleScope = (key) => {
    setScopes((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    )
  }

  const handleCopy = async () => {
    if (!createdToken?.token) return
    try {
      await navigator.clipboard.writeText(createdToken.token)
      setCopied(true)
      showToast?.('Token MCP copiado!', 'success')
      setTimeout(() => setCopied(false), 2500)
    } catch {
      showToast?.('Não foi possível copiar automaticamente.', 'error')
    }
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    if (name.trim().length < 2) {
      setLocalError('Informe um nome para identificar o token.')
      return
    }
    if (scopes.length === 0) {
      setLocalError('Selecione pelo menos um escopo.')
      return
    }
    setLocalError('')
    onSubmit({
      name: name.trim(),
      scopes,
      expires_in_days: expiresInDays ? Number(expiresInDays) : null,
    })
  }

  return (
    <ModalShell
      isOpen={isOpen}
      size="sm"
      title={createdToken ? 'Token MCP criado' : 'Gerar token MCP'}
      onClose={submitting ? () => {} : onClose}
      footer={
        createdToken ? (
          <>
            <button type="button" className="btn btn-outline" onClick={onClose}>
              Fechar
            </button>
            <button type="button" className="btn btn-primary" onClick={handleCopy}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copiado' : 'Copiar token'}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={submitting}>
              Cancelar
            </button>
            <button type="submit" form="mcp-token-form" className="btn btn-primary" disabled={submitting}>
              {submitting && <Loader2 size={15} className="spin" />}
              Gerar token
            </button>
          </>
        )
      }
    >
      {createdToken ? (
        <div>
          <div
            style={{
              background: '#fef3c7',
              border: '1px solid #fcd34d',
              color: '#92400e',
              padding: '10px 12px',
              borderRadius: 8,
              fontSize: 12.5,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
              marginBottom: 14,
            }}
          >
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              Guarde este token agora. Por segurança, o valor completo aparece <strong>apenas uma vez</strong>.
            </span>
          </div>

          <div className="form-group" style={{ marginBottom: 4 }}>
            <label className="form-label" htmlFor="created-mcp-token">
              Token ({createdToken.name})
            </label>
            <input
              id="created-mcp-token"
              type="text"
              className="input"
              readOnly
              value={createdToken.token}
              onFocus={(e) => e.target.select()}
              style={{ fontFamily: 'monospace', fontSize: 12.5, background: '#f8fafc' }}
            />
          </div>
        </div>
      ) : (
        <form id="mcp-token-form" autoComplete="off" onSubmit={handleSubmit}>
          {localError && (
            <div className="login-error" role="alert" style={{ marginBottom: 14 }}>
              {localError}
            </div>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="mcp-token-name">
              Nome do token
            </label>
            <input
              id="mcp-token-name"
              name="mcp_token_nome"
              type="text"
              className="input"
              autoComplete="off"
              placeholder="Ex.: Robocode Automação"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="mcp-token-expiry">
              Validade
            </label>
            <select
              id="mcp-token-expiry"
              className="select"
              style={{ width: '100%' }}
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(e.target.value)}
            >
              <option value="">Sem expiração</option>
              <option value="30">30 dias</option>
              <option value="90">90 dias</option>
              <option value="365">1 ano</option>
            </select>
          </div>

          <div className="form-group" style={{ marginBottom: 4 }}>
            <span className="form-label">Escopos permitidos</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {availableScopes.map((scope) => {
                const checked = scopes.includes(scope.key)
                return (
                  <label
                    key={scope.key}
                    className="toggle-row"
                    style={{
                      background: checked ? '#f0f9ff' : '#f8fafc',
                      borderColor: checked ? '#7dd3fc' : '#e2e8f0',
                      color: checked ? '#0c4a6e' : '#334155',
                      fontWeight: 500,
                      alignItems: 'flex-start',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleScope(scope.key)}
                      style={{ marginTop: 2 }}
                    />
                    <span>
                      <strong>{scope.label}</strong>{' '}
                      <code style={{ fontSize: 11.5, color: '#64748b' }}>({scope.key})</code>
                      <small style={{ display: 'block', fontSize: 11.5, color: '#64748b', fontWeight: 400 }}>
                        {scope.description}
                      </small>
                    </span>
                  </label>
                )
              })}
            </div>
          </div>
        </form>
      )}
    </ModalShell>
  )
}

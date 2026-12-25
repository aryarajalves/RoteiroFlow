import React, { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Copy, KeyRound, Loader2, Plug, Plus, Trash2 } from 'lucide-react'
import { api } from '../api/client'
import { ConfirmModal } from './ConfirmModal'
import { CreateMcpTokenModal } from './CreateMcpTokenModal'
import { formatDateTimeBR } from './StatusBadge'

export function McpTab({ showToast }) {
  const [loading, setLoading] = useState(true)
  const [loadingTokens, setLoadingTokens] = useState(false)
  const [info, setInfo] = useState(null)
  const [tokens, setTokens] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(5)
  const [totalPages, setTotalPages] = useState(1)

  const [createOpen, setCreateOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createdToken, setCreatedToken] = useState(null)

  const [revokeTarget, setRevokeTarget] = useState(null)
  const [revoking, setRevoking] = useState(false)

  const loadInfo = useCallback(async () => {
    setLoading(true)
    try {
      const infoRes = await api.getMcpInfo()
      setInfo(infoRes)
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast])

  const loadTokens = useCallback(
    async (pageToLoad = page, limitToLoad = limit) => {
      setLoadingTokens(true)
      try {
        const tokensRes = await api.listMcpTokens(pageToLoad, limitToLoad)
        setTokens(tokensRes.items || [])
        setTotal(tokensRes.total || 0)
        setTotalPages(tokensRes.total_pages || 1)
      } catch (err) {
        showToast(err.message, 'error')
      } finally {
        setLoadingTokens(false)
      }
    },
    [page, limit, showToast],
  )

  useEffect(() => {
    loadInfo()
  }, [loadInfo])

  useEffect(() => {
    loadTokens(page, limit)
  }, [page, limit, loadTokens])

  const copyText = async (value, label) => {
    try {
      await navigator.clipboard.writeText(value)
      showToast(`${label} copiado!`, 'success')
    } catch {
      showToast('Não foi possível copiar automaticamente.', 'error')
    }
  }

  const handleCreateToken = async (payload) => {
    setCreating(true)
    try {
      const res = await api.createMcpToken(payload)
      setCreatedToken(res)
      showToast('Token MCP gerado com sucesso!', 'success')
      setPage(1)
      await loadTokens(1, limit)
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setCreating(false)
    }
  }

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return
    setRevoking(true)
    try {
      await api.deleteMcpToken(revokeTarget.id)
      setRevokeTarget(null)
      showToast('Token MCP revogado com sucesso.', 'success')
      const nextPage = tokens.length === 1 && page > 1 ? page - 1 : page
      setPage(nextPage)
      await loadTokens(nextPage, limit)
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setRevoking(false)
    }
  }

  const startIndex = total === 0 ? 0 : (page - 1) * limit + 1
  const endIndex = Math.min(page * limit, total)

  if (loading) {
    return (
      <div className="card">
        <div className="empty-state">
          <Loader2 size={24} className="spin" style={{ color: '#0284c7' }} />
          <p style={{ marginTop: 10, marginBottom: 0 }}>Carregando configuração MCP...</p>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="settings-card-body">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Plug size={17} style={{ color: '#0284c7' }} />
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
              Conexão MCP
            </h2>
          </div>
          <p style={{ margin: '0 0 18px', fontSize: 13.5, color: '#64748b', lineHeight: 1.5 }}>
            Use estes dados para conectar o <strong>RoteiroFlow</strong> ao Robocode, OpenBot ou qualquer cliente MCP.
            Transporte: <strong>Streamable HTTP</strong> ({info?.tools_count || 8} ferramentas de roteiros).
          </p>

          <div className="form-group">
            <label className="form-label">URL do servidor MCP</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="input"
                readOnly
                value={info?.mcp_url || ''}
                style={{ fontFamily: 'monospace', fontSize: 13, background: '#f8fafc' }}
              />
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => copyText(info?.mcp_url || '', 'URL MCP')}
              >
                <Copy size={14} />
                Copiar
              </button>
            </div>
          </div>

          <div className="form-row">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Cabeçalho (chave)</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  className="input"
                  readOnly
                  value="Authorization"
                  style={{ fontFamily: 'monospace', fontSize: 13, background: '#f8fafc' }}
                />
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => copyText('Authorization', 'Cabeçalho')}
                >
                  <Copy size={14} />
                  Copiar
                </button>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Cabeçalho (valor)</label>
              <input
                type="text"
                className="input"
                readOnly
                value="Bearer <seu token rf_...>"
                style={{ fontFamily: 'monospace', fontSize: 13, background: '#f8fafc', color: '#64748b' }}
              />
            </div>
          </div>

          {!info?.public_app_url_configured && (
            <div
              style={{
                marginTop: 16,
                background: '#fffbeb',
                border: '1px solid #fde68a',
                color: '#92400e',
                borderRadius: 9,
                padding: '10px 14px',
                fontSize: 12.5,
              }}
            >
              A variável <code>PUBLIC_APP_URL</code> não está configurada no servidor. Em produção, defina-a no{' '}
              <code>backend/.env</code> para exibir a URL pública completa automaticamente.
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="list-header" style={{ padding: '16px 22px', background: '#ffffff' }}>
          <div>
            <strong style={{ fontSize: 15.5, color: '#0f172a' }}>Tokens de acesso</strong>
            <div style={{ fontSize: 12.5, color: '#64748b', fontWeight: 400, marginTop: 2 }}>
              Cada token tem seus próprios escopos e validade opcional. O valor completo só aparece na criação.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setCreatedToken(null)
              setCreateOpen(true)
            }}
          >
            <Plus size={15} />
            Gerar token
          </button>
        </div>

        {loadingTokens ? (
          <div className="empty-state" style={{ padding: '42px 24px' }}>
            <Loader2 size={24} className="spin" style={{ color: '#0284c7' }} />
            <p style={{ marginTop: 10, marginBottom: 0 }}>Carregando tokens...</p>
          </div>
        ) : tokens.length === 0 ? (
          <div className="empty-state" style={{ padding: '42px 24px' }}>
            <KeyRound size={28} style={{ color: '#94a3b8' }} />
            <p style={{ marginTop: 10, marginBottom: 0 }}>Nenhum token de acesso gerado ainda.</p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="logs-table">
              <thead>
                <tr>
                  <th>Nome / Prefixo</th>
                  <th>Escopos</th>
                  <th>Último uso</th>
                  <th>Validade</th>
                  <th style={{ textAlign: 'right' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {tokens.map((tok) => (
                  <tr key={tok.id}>
                    <td>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>{tok.name}</div>
                      <code style={{ fontSize: 12, color: '#64748b' }}>{tok.token_prefix}</code>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                        {tok.scopes.map((s) => (
                          <span key={s} className="badge badge-pending" style={{ background: '#e0f2fe', color: '#0369a1' }}>
                            {s}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12.5, color: '#64748b' }}>
                      {tok.last_used_at ? formatDateTimeBR(tok.last_used_at) : 'Nunca usado'}
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12.5, color: '#64748b' }}>
                      {tok.expires_at ? formatDateTimeBR(tok.expires_at) : 'Sem expiração'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn-icon-danger"
                        title="Revogar token"
                        aria-label={`Revogar ${tok.name}`}
                        onClick={() => setRevokeTarget(tok)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="list-footer" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span>
              Mostrando <strong>{startIndex}</strong>-<strong>{endIndex}</strong> de{' '}
              <strong>{total}</strong>
            </span>
            <span style={{ color: '#94a3b8' }}>Exibir:</span>
            <select
              className="select"
              aria-label="Tokens por página"
              style={{ minWidth: 120, padding: '4px 8px', fontSize: 12.5 }}
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value))
                setPage(1)
              }}
            >
              <option value={5}>5 por página</option>
              <option value={10}>10 por página</option>
              <option value={20}>20 por página</option>
            </select>
          </div>

          <div className="pagination-controls">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={page <= 1 || loadingTokens}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={14} />
              Anterior
            </button>
            <span style={{ padding: '0 6px', fontWeight: 600, color: '#334155' }}>
              Página {page} de {totalPages}
            </span>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={page >= totalPages || loadingTokens}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Próxima
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      <CreateMcpTokenModal
        isOpen={createOpen}
        availableScopes={info?.available_scopes || []}
        submitting={creating}
        createdToken={createdToken}
        onClose={() => {
          setCreateOpen(false)
          setCreatedToken(null)
        }}
        onSubmit={handleCreateToken}
        showToast={showToast}
      />

      <ConfirmModal
        isOpen={Boolean(revokeTarget)}
        loading={revoking}
        title="Revogar token MCP"
        message={`Tem certeza que deseja revogar o token "${revokeTarget?.name || ''}"? Qualquer automação usando este token perderá o acesso imediatamente.`}
        confirmLabel="Revogar"
        onCancel={() => setRevokeTarget(null)}
        onConfirm={handleConfirmRevoke}
      />
    </div>
  )
}

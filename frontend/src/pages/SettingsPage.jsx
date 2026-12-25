import React, { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  History,
  Loader2,
  Plug,
  RefreshCw,
  Save,
  Send,
  Settings,
  XCircle,
} from 'lucide-react'
import { api } from '../api/client'
import { McpTab } from '../components/McpTab'
import { formatDateTimeBR } from '../components/StatusBadge'

const LOGS_LIMIT = 20
const SETTINGS_TAB_KEY = 'rf_settings_tab'
const VALID_SETTINGS_TABS = new Set(['config', 'logs', 'mcp'])

function getInitialSettingsTab() {
  try {
    const saved = localStorage.getItem(SETTINGS_TAB_KEY)
    return VALID_SETTINGS_TABS.has(saved) ? saved : 'config'
  } catch {
    return 'config'
  }
}

export function SettingsPage({ showToast }) {
  const [activeTab, setActiveTabState] = useState(getInitialSettingsTab) // 'config' | 'logs' | 'mcp'

  const setActiveTab = useCallback((nextTab) => {
    const safeTab = VALID_SETTINGS_TABS.has(nextTab) ? nextTab : 'config'
    setActiveTabState(safeTab)
    try {
      localStorage.setItem(SETTINGS_TAB_KEY, safeTab)
    } catch {
      // ignora erro de storage
    }
  }, [])

  const [loadingConfig, setLoadingConfig] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)

  const [name, setName] = useState('OpenBot')
  const [webhookUrl, setWebhookUrl] = useState('')
  const [secretToken, setSecretToken] = useState('')
  const [secretPreview, setSecretPreview] = useState('')
  const [hasSecret, setHasSecret] = useState(false)
  const [isEnabled, setIsEnabled] = useState(true)
  const [enabledEvents, setEnabledEvents] = useState(['script.approved', 'script.published'])
  const [availableEvents, setAvailableEvents] = useState([])

  const [loadingLogs, setLoadingLogs] = useState(false)
  const [logs, setLogs] = useState([])
  const [logsTotal, setLogsTotal] = useState(0)
  const [logsPage, setLogsPage] = useState(1)
  const [logsTotalPages, setLogsTotalPages] = useState(1)

  const loadSettings = useCallback(async () => {
    setLoadingConfig(true)
    try {
      const setting = await api.getWebhookSettings()
      setName(setting.name || 'OpenBot')
      setWebhookUrl(setting.webhook_url || '')
      setHasSecret(Boolean(setting.has_secret))
      setSecretPreview(setting.secret_preview || '')
      setIsEnabled(Boolean(setting.is_enabled))
      setEnabledEvents(setting.enabled_events || [])
      setAvailableEvents(setting.available_events || [])
      setSecretToken('')
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setLoadingConfig(false)
    }
  }, [showToast])

  const loadLogs = useCallback(
    async (pageToLoad = logsPage) => {
      setLoadingLogs(true)
      try {
        const res = await api.listWebhookLogs(pageToLoad, LOGS_LIMIT)
        setLogs(res.items || [])
        setLogsTotal(res.total || 0)
        setLogsPage(res.page || 1)
        setLogsTotalPages(res.total_pages || 1)
      } catch (err) {
        showToast(err.message, 'error')
      } finally {
        setLoadingLogs(false)
      }
    },
    [logsPage, showToast],
  )

  useEffect(() => {
    loadSettings()
  }, [loadSettings])

  useEffect(() => {
    loadLogs(logsPage)
  }, [logsPage, loadLogs])

  const toggleEvent = (eventKey) => {
    setEnabledEvents((prev) =>
      prev.includes(eventKey) ? prev.filter((k) => k !== eventKey) : [...prev, eventKey],
    )
  }

  const handleSelectAllEvents = () => {
    setEnabledEvents(availableEvents.map((e) => e.key))
  }

  const handleClearAllEvents = () => {
    setEnabledEvents([])
  }

  const handleSave = async (event) => {
    event.preventDefault()
    setSaving(true)
    try {
      const updated = await api.updateWebhookSettings({
        name: name.trim() || 'OpenBot',
        webhook_url: webhookUrl.trim(),
        secret_token: secretToken.trim() || undefined,
        is_enabled: isEnabled,
        enabled_events: enabledEvents,
      })
      setHasSecret(Boolean(updated.has_secret))
      setSecretPreview(updated.secret_preview || '')
      setEnabledEvents(updated.enabled_events || [])
      setSecretToken('')
      showToast('Configuração do webhook OpenBot salva com sucesso.', 'success')
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleTest = async () => {
    setTesting(true)
    try {
      const result = await api.testWebhook()
      showToast(result.message, result.success ? 'success' : 'error')
      setLogsPage(1)
      await loadLogs(1)
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setTesting(false)
    }
  }

  const startIndex = logsTotal === 0 ? 0 : (logsPage - 1) * LOGS_LIMIT + 1
  const endIndex = Math.min(logsPage * LOGS_LIMIT, logsTotal)

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Configuração & OpenBot</h1>
        <span className="page-counter">Webhook e eventos automáticos</span>
      </div>

      <div className="tabs" style={{ marginBottom: 18 }}>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'config' ? 'active' : ''}`}
          onClick={() => setActiveTab('config')}
        >
          <Settings size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          Configuração
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'logs' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('logs')
            loadLogs(logsPage)
          }}
        >
          <History size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          Histórico de disparos ({logsTotal})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'mcp' ? 'active' : ''}`}
          onClick={() => setActiveTab('mcp')}
        >
          <Plug size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          MCP & Tokens
        </button>
      </div>

      {activeTab === 'mcp' && <McpTab showToast={showToast} />}

      {activeTab === 'config' && (
        <div className="card">
          <div className="settings-card-body">
            {loadingConfig ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#64748b' }}>
                <Loader2 size={16} className="spin" />
                Carregando configurações...
              </div>
            ) : (
              <form autoComplete="off" onSubmit={handleSave}>
                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label" htmlFor="webhook-name-input">
                      Nome da integração
                    </label>
                    <input
                      id="webhook-name-input"
                      name="integracao_nome"
                      type="text"
                      className="input"
                      autoComplete="off"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <span className="form-label">Status</span>
                    <label className="toggle-row">
                      <input
                        type="checkbox"
                        checked={isEnabled}
                        onChange={(e) => setIsEnabled(e.target.checked)}
                      />
                      Integração ativa
                    </label>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="webhook-url-input">
                    URL do Webhook (OpenBot)
                  </label>
                  <input
                    id="webhook-url-input"
                    name="openbot_webhook_url"
                    type="url"
                    className="input"
                    autoComplete="off"
                    placeholder="https://seu-openbot.com/webhook/roteiros"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="webhook-secret-input">
                    Token secreto opcional (header X-Webhook-Secret)
                  </label>
                  <input
                    id="webhook-secret-input"
                    name="openbot_secret_token"
                    type="password"
                    className="input"
                    autoComplete="new-password"
                    placeholder={
                      hasSecret ? `Salvo atualmente: ${secretPreview}` : 'Deixe vazio se não usar token'
                    }
                    value={secretToken}
                    onChange={(e) => setSecretToken(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 8,
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span className="form-label" style={{ marginBottom: 0 }}>
                      Eventos para disparar ({enabledEvents.length}/{availableEvents.length})
                    </span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={handleSelectAllEvents}
                      >
                        Marcar todos
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={handleClearAllEvents}
                      >
                        Desmarcar todos
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
                      gap: 10,
                    }}
                  >
                    {availableEvents.map((evt) => {
                      const checked = enabledEvents.includes(evt.key)
                      return (
                        <label
                          key={evt.key}
                          className="toggle-row"
                          style={{
                            background: checked ? '#f0f9ff' : '#f8fafc',
                            borderColor: checked ? '#7dd3fc' : '#e2e8f0',
                            color: checked ? '#0c4a6e' : '#334155',
                            fontWeight: 500,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleEvent(evt.key)}
                          />
                          <span>
                            {evt.label}
                            <small
                              style={{
                                display: 'block',
                                fontSize: 11,
                                color: '#64748b',
                                fontWeight: 400,
                              }}
                            >
                              {evt.key}
                            </small>
                          </span>
                        </label>
                      )
                    })}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={handleTest}
                    disabled={testing || !webhookUrl.trim()}
                  >
                    {testing ? <Loader2 size={15} className="spin" /> : <Send size={15} />}
                    Testar disparo
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={saving}>
                    {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
                    Salvar configuração
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {activeTab === 'logs' && (
        <div className="card">
          <div className="list-header">
            <strong>Histórico de disparos ({logsTotal})</strong>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => loadLogs(logsPage)}
              disabled={loadingLogs}
            >
              <RefreshCw size={13} className={loadingLogs ? 'spin' : ''} />
              Atualizar
            </button>
          </div>

          {loadingLogs ? (
            <div className="empty-state">
              <Loader2 size={24} className="spin" style={{ color: '#0284c7' }} />
              <p style={{ marginTop: 10, marginBottom: 0 }}>Carregando histórico...</p>
            </div>
          ) : logs.length === 0 ? (
            <div className="empty-state" style={{ padding: 42 }}>
              <p style={{ margin: 0 }}>Nenhum disparo de webhook registrado ainda.</p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="logs-table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Evento</th>
                    <th>Status</th>
                    <th>URL / Detalhe</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatDateTimeBR(log.created_at)}</td>
                      <td>
                        <code style={{ fontSize: 12, color: '#334155' }}>{log.event_type}</code>
                      </td>
                      <td>
                        {log.success ? (
                          <span className="badge badge-approved">
                            <CheckCircle2 size={11} /> HTTP {log.response_status}
                          </span>
                        ) : (
                          <span className="badge badge-rejected">
                            <XCircle size={11} />{' '}
                            {log.response_status ? `HTTP ${log.response_status}` : 'Falha'}
                          </span>
                        )}
                      </td>
                      <td style={{ maxWidth: 380, wordBreak: 'break-word' }}>
                        <div>{log.target_url}</div>
                        {log.error_message && (
                          <div style={{ color: '#b91c1c', fontSize: 12, marginTop: 3 }}>
                            {log.error_message}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="list-footer">
            <span>
              Mostrando <strong>{startIndex}</strong> a <strong>{endIndex}</strong> de{' '}
              <strong>{logsTotal}</strong> disparos (máx. {LOGS_LIMIT} por página)
            </span>

            <div className="pagination-controls">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={logsPage <= 1 || loadingLogs}
                onClick={() => setLogsPage((prev) => Math.max(1, prev - 1))}
              >
                <ChevronLeft size={14} />
                Anterior
              </button>
              <span style={{ padding: '0 6px', fontWeight: 600, color: '#334155' }}>
                {logsPage} / {logsTotalPages}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={logsPage >= logsTotalPages || loadingLogs}
                onClick={() => setLogsPage((prev) => Math.min(logsTotalPages, prev + 1))}
              >
                Próxima
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

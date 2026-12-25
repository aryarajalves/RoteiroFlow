import React, { useEffect, useState } from 'react'
import {
  CheckCircle2,
  GitCompare,
  History,
  Loader2,
  MessageSquareWarning,
  Pencil,
  Rocket,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react'
import { ModalShell } from './ModalShell'
import { DiffViewer } from './DiffViewer'
import {
  STATUS_OPTIONS,
  StatusBadge,
  UrgentBadge,
  formatDateBR,
  formatDateTimeBR,
} from './StatusBadge'

export function ScriptDetailModal({
  isOpen,
  script,
  role,
  loadingAction = false,
  onClose,
  onApprove,
  onPublish,
  onChangeStatus,
  onExpertEdit,
  onRequestChanges,
  onReject,
  onOpenCreatorEdit,
  onRequestDelete,
}) {
  const [tab, setTab] = useState('read')
  const [editTitle, setEditTitle] = useState('')
  const [editBody, setEditBody] = useState('')
  const [feedbackNote, setFeedbackNote] = useState('')
  const [noteModalMode, setNoteModalMode] = useState(null) // 'changes' | 'reject' | null

  useEffect(() => {
    if (!isOpen || !script) return
    setEditTitle(script.title)
    setEditBody(script.body)
    setFeedbackNote('')
    setNoteModalMode(null)
    setTab(script.status === 'expert_edited' && role === 'creator' ? 'diff' : 'read')
  }, [isOpen, script, role])

  if (!script) return null

  const canApproveDirect =
    (role === 'expert' && script.status === 'pending_approval') ||
    (role === 'creator' && script.status === 'expert_edited')

  const footer = (
    <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 10, flexWrap: 'wrap' }}>
      <button
        type="button"
        className="btn btn-danger-outline btn-sm"
        onClick={() => onRequestDelete(script)}
        disabled={loadingAction}
      >
        <Trash2 size={14} />
        Excluir
      </button>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {role === 'creator' && (
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => onOpenCreatorEdit(script)}
            disabled={loadingAction}
          >
            <Pencil size={14} />
            Editar roteiro
          </button>
        )}

        {role === 'expert' && tab !== 'expert-edit' && (
          <>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setNoteModalMode('changes')}
              disabled={loadingAction}
            >
              <MessageSquareWarning size={14} />
              Pedir ajuste
            </button>
            <button
              type="button"
              className="btn btn-danger-outline"
              onClick={() => setNoteModalMode('reject')}
              disabled={loadingAction}
            >
              <XCircle size={14} />
              Reprovar
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setTab('expert-edit')}
              disabled={loadingAction}
            >
              <Pencil size={14} />
              Sugerir edição
            </button>
          </>
        )}

        {tab === 'expert-edit' && role === 'expert' && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onExpertEdit({ title: editTitle, body: editBody, feedback_note: feedbackNote })}
            disabled={loadingAction || !editBody.trim()}
          >
            {loadingAction ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
            Enviar edição ao criador
          </button>
        )}

        {canApproveDirect && tab !== 'expert-edit' && (
          <button
            type="button"
            className="btn btn-success"
            onClick={() => onApprove(script, role)}
            disabled={loadingAction}
          >
            {loadingAction ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
            {role === 'creator' ? 'Aprovar edição e enviar ao OpenBot' : 'Aprovar e enviar ao OpenBot'}
          </button>
        )}

        {script.status === 'approved' && tab !== 'expert-edit' && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onPublish(script)}
            disabled={loadingAction}
          >
            {loadingAction ? <Loader2 size={14} className="spin" /> : <Rocket size={14} />}
            Publicar roteiro
          </button>
        )}
      </div>
    </div>
  )

  return (
    <ModalShell
      isOpen={isOpen}
      size="lg"
      title={script.title}
      onClose={loadingAction ? () => {} : onClose}
      headerExtra={
        <>
          {script.is_urgent && <UrgentBadge />}
          <StatusBadge status={script.status} />
        </>
      }
      footer={footer}
    >
      <div
        style={{
          fontSize: 12.5,
          color: '#64748b',
          marginBottom: 14,
          display: 'flex',
          gap: 16,
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <span>Publicação prevista: <strong style={{ color: '#0f172a' }}>{formatDateBR(script.publish_date)}</strong></span>
          <span>Criado em {formatDateTimeBR(script.created_at)}</span>
          {script.approved_at && <span>Aprovado em {formatDateTimeBR(script.approved_at)}</span>}
          {script.published_at && (
            <span style={{ color: '#1d4ed8', fontWeight: 600 }}>
              Publicado em {formatDateTimeBR(script.published_at)}
            </span>
          )}
        </div>

        {onChangeStatus && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <label htmlFor="detail-status-select" style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>
              Status:
            </label>
            <select
              id="detail-status-select"
              className="select"
              style={{ minWidth: 180, padding: '5px 10px', fontSize: 12.5 }}
              value={script.status}
              disabled={loadingAction}
              onChange={(e) => {
                const next = e.target.value
                if (next && next !== script.status) {
                  onChangeStatus(script, next)
                }
              }}
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {script.feedback_note && (
        <div className="feedback-callout">
          <strong>Observação do expert:</strong> {script.feedback_note}
        </div>
      )}

      {noteModalMode && (
        <form
          autoComplete="off"
          style={{
            border: '1px solid #fecaca',
            background: '#fffafb',
            borderRadius: 10,
            padding: 14,
            marginBottom: 16,
          }}
          onSubmit={(e) => {
            e.preventDefault()
            if (noteModalMode === 'changes') {
              onRequestChanges(script, feedbackNote)
            } else {
              onReject(script, feedbackNote)
            }
          }}
        >
          <label className="form-label">
            {noteModalMode === 'changes' ? 'Descreva o ajuste necessário' : 'Motivo da reprovação (opcional)'}
          </label>
          <textarea
            className="textarea"
            style={{ minHeight: 86, marginBottom: 10 }}
            autoComplete="off"
            value={feedbackNote}
            onChange={(e) => setFeedbackNote(e.target.value)}
            placeholder="Escreva de forma direta o que precisa mudar..."
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setNoteModalMode(null)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={loadingAction}>
              {loadingAction && <Loader2 size={14} className="spin" />}
              Confirmar
            </button>
          </div>
        </form>
      )}

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'read' ? 'active' : ''}`} onClick={() => setTab('read')}>
          Roteiro atual
        </button>
        <button type="button" className={`tab-btn ${tab === 'diff' ? 'active' : ''}`} onClick={() => setTab('diff')}>
          <GitCompare size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          Comparar alterações
          {script.has_edits ? ' •' : ''}
        </button>
        {role === 'expert' && (
          <button
            type="button"
            className={`tab-btn ${tab === 'expert-edit' ? 'active' : ''}`}
            onClick={() => setTab('expert-edit')}
          >
            <Pencil size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Editar texto
          </button>
        )}
        <button
          type="button"
          className={`tab-btn ${tab === 'history' ? 'active' : ''}`}
          onClick={() => setTab('history')}
        >
          <History size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          Histórico ({script.versions?.length || 0})
        </button>
      </div>

      {tab === 'read' && (
        <div>
          <div className="script-text-box">{script.body}</div>
          {script.images?.length > 0 && (
            <div style={{ marginTop: 18 }}>
              <div className="form-label">Imagens anexadas ({script.images.length})</div>
              <div className="images-grid">
                {script.images.map((img) => (
                  <a
                    key={img.id}
                    href={img.url}
                    target="_blank"
                    rel="noreferrer"
                    className="image-tile"
                    title={img.original_name}
                  >
                    <img src={img.url} alt={img.original_name} />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'diff' && (
        <DiffViewer segments={script.diff_segments} summary={script.diff_summary} />
      )}

      {tab === 'expert-edit' && role === 'expert' && (
        <form autoComplete="off" onSubmit={(e) => e.preventDefault()}>
          <div className="form-group">
            <label className="form-label">Título</label>
            <input
              type="text"
              className="input"
              autoComplete="off"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Texto sugerido</label>
            <textarea
              className="textarea"
              autoComplete="off"
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label className="form-label">O que você mudou e por quê (opcional)</label>
            <input
              type="text"
              className="input"
              autoComplete="off"
              value={feedbackNote}
              onChange={(e) => setFeedbackNote(e.target.value)}
              placeholder="Ex.: Suavizei a promessa e deixei o CTA mais direto"
            />
          </div>
        </form>
      )}

      {tab === 'history' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {(script.versions || []).map((ver) => (
            <div
              key={ver.id}
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: 10,
                padding: '12px 14px',
                background: '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 6 }}>
                <strong>
                  v{ver.version_number} — {ver.summary || 'Atualização'}
                </strong>
                <span style={{ color: '#64748b' }}>
                  {ver.author_role === 'expert' ? 'Expert' : 'Criador'} • {formatDateTimeBR(ver.created_at)}
                </span>
              </div>
              <div style={{ fontSize: 13, color: '#334155', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                {ver.body}
              </div>
            </div>
          ))}
        </div>
      )}
    </ModalShell>
  )
}

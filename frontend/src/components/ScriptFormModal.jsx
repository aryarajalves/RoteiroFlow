import React, { useEffect, useRef, useState } from 'react'
import { Flame, ImagePlus, Loader2, Trash2 } from 'lucide-react'
import { ModalShell } from './ModalShell'

export function ScriptFormModal({
  isOpen,
  initialScript = null,
  submitting = false,
  onClose,
  onSubmit,
  onDeleteExistingImage,
}) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [publishDate, setPublishDate] = useState('')
  const [isUrgent, setIsUrgent] = useState(false)
  const [resendToExpert, setResendToExpert] = useState(true)
  const [newFiles, setNewFiles] = useState([]) // [{ file, previewUrl }]
  const [localError, setLocalError] = useState('')
  const previewUrlsRef = useRef([])

  const revokeAllPreviews = () => {
    previewUrlsRef.current.forEach((url) => {
      if (url && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(url)
      }
    })
    previewUrlsRef.current = []
  }

  useEffect(() => {
    if (!isOpen) {
      revokeAllPreviews()
      return
    }
    revokeAllPreviews()
    setTitle(initialScript?.title || '')
    setBody(initialScript?.body || '')
    setPublishDate(initialScript?.publish_date || '')
    setIsUrgent(Boolean(initialScript?.is_urgent))
    setResendToExpert(true)
    setNewFiles([])
    setLocalError('')
  }, [isOpen, initialScript])

  useEffect(() => () => revokeAllPreviews(), [])

  const handleFileChange = (event) => {
    const selected = Array.from(event.target.files || [])
    if (!selected.length) return
    const existingCount = (initialScript?.images?.length || 0) + newFiles.length
    if (existingCount + selected.length > 6) {
      setLocalError('Cada roteiro pode ter no máximo 6 imagens.')
      return
    }
    setLocalError('')
    const mapped = selected.map((file) => {
      const previewUrl =
        typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : ''
      if (previewUrl) previewUrlsRef.current.push(previewUrl)
      return { file, previewUrl }
    })
    setNewFiles((prev) => [...prev, ...mapped])
    event.target.value = ''
  }

  const removeNewFile = (index) => {
    setNewFiles((prev) => {
      const target = prev[index]
      if (target?.previewUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(target.previewUrl)
        previewUrlsRef.current = previewUrlsRef.current.filter((u) => u !== target.previewUrl)
      }
      return prev.filter((_, idx) => idx !== index)
    })
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    if (!title.trim()) {
      setLocalError('Informe o nome do roteiro.')
      return
    }
    if (!body.trim()) {
      setLocalError('Informe o texto do roteiro.')
      return
    }
    setLocalError('')
    onSubmit({
      title: title.trim(),
      body: body.trim(),
      publish_date: publishDate || null,
      is_urgent: isUrgent,
      resend_to_expert: Boolean(initialScript && resendToExpert),
      files: newFiles.map((item) => item.file),
    })
  }

  return (
    <ModalShell
      isOpen={isOpen}
      title={initialScript ? 'Editar roteiro' : 'Novo roteiro'}
      onClose={submitting ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={submitting}>
            Cancelar
          </button>
          <button type="submit" form="script-form" className="btn btn-primary" disabled={submitting}>
            {submitting && <Loader2 size={15} className="spin" />}
            {initialScript ? 'Salvar alterações' : 'Enviar para aprovação'}
          </button>
        </>
      }
    >
      <form id="script-form" autoComplete="off" onSubmit={handleSubmit}>
        {localError && (
          <div
            style={{
              background: '#fee2e2',
              color: '#991b1b',
              padding: '10px 12px',
              borderRadius: 8,
              fontSize: 13,
              marginBottom: 14,
            }}
          >
            {localError}
          </div>
        )}

        <div className="form-group">
          <label className="form-label" htmlFor="script-title-input">
            Nome do roteiro
          </label>
          <input
            id="script-title-input"
            name="roteiro_titulo"
            type="text"
            className="input"
            autoComplete="off"
            maxLength={200}
            placeholder="Ex.: Reels — 3 erros que travam suas vendas"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className="form-row">
          <div className="form-group">
            <label className="form-label" htmlFor="script-date-input">
              Data prevista de publicação
            </label>
            <input
              id="script-date-input"
              name="roteiro_data_publicacao"
              type="date"
              className="input"
              autoComplete="off"
              value={publishDate}
              onChange={(e) => setPublishDate(e.target.value)}
            />
          </div>

          <div className="form-group">
            <span className="form-label">Prioridade</span>
            <label className={`toggle-row ${isUrgent ? 'urgent-checked' : ''}`}>
              <input
                type="checkbox"
                checked={isUrgent}
                onChange={(e) => setIsUrgent(e.target.checked)}
              />
              <Flame size={15} />
              Marcar como urgente
            </label>
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="script-body-input">
            Texto do roteiro
          </label>
          <textarea
            id="script-body-input"
            name="roteiro_corpo"
            className="textarea"
            autoComplete="off"
            placeholder="Cole ou escreva aqui o roteiro completo..."
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label className="form-label">Imagens de referência (opcional, máx. 6)</label>
          <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
            <ImagePlus size={15} />
            Adicionar imagens
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
          </label>

          {((initialScript?.images?.length || 0) > 0 || newFiles.length > 0) && (
            <div className="images-grid">
              {initialScript?.images?.map((img) => (
                <div key={img.id} className="image-tile">
                  <img src={img.url} alt={img.original_name} />
                  {onDeleteExistingImage && (
                    <button
                      type="button"
                      className="image-tile-remove"
                      title="Remover imagem"
                      onClick={() => onDeleteExistingImage(img)}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
              {newFiles.map((item, idx) => (
                <div key={`${item.file.name}-${idx}`} className="image-tile" title={item.file.name}>
                  {item.previewUrl ? (
                    <img src={item.previewUrl} alt={item.file.name} />
                  ) : (
                    <div
                      style={{
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 8,
                        fontSize: 11,
                        color: '#334155',
                        textAlign: 'center',
                        wordBreak: 'break-word',
                      }}
                    >
                      {item.file.name}
                    </div>
                  )}
                  <button
                    type="button"
                    className="image-tile-remove"
                    title="Remover arquivo"
                    aria-label={`Remover ${item.file.name}`}
                    onClick={() => removeNewFile(idx)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {initialScript && (
          <label className="checkbox-label" style={{ fontSize: 13, color: '#334155' }}>
            <input
              type="checkbox"
              checked={resendToExpert}
              onChange={(e) => setResendToExpert(e.target.checked)}
            />
            Reenviar para fila de aprovação do expert ao salvar
          </label>
        )}
      </form>
    </ModalShell>
  )
}

import React, { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { DdiSelect } from './DdiSelect'
import { ModalShell } from './ModalShell'

function splitWhatsapp(raw) {
  const value = String(raw || '').trim()
  if (!value) return { ddi: '+55', phone: '' }
  const match = value.match(/^(\+\d{1,4})\s*(.*)$/)
  if (match) {
    return { ddi: match[1], phone: match[2].trim() }
  }
  return { ddi: '+55', phone: value }
}

export function EditUserModal({
  isOpen,
  user = null,
  submitting = false,
  onClose,
  onSubmit,
}) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [ddi, setDdi] = useState('+55')
  const [whatsapp, setWhatsapp] = useState('')
  const [role, setRole] = useState('user')
  const [isActive, setIsActive] = useState(true)
  const [localError, setLocalError] = useState('')

  useEffect(() => {
    if (!isOpen || !user) return
    const parsedPhone = splitWhatsapp(user.whatsapp)
    setName(user.name || '')
    setEmail(user.email || '')
    setDdi(parsedPhone.ddi)
    setWhatsapp(parsedPhone.phone)
    setRole(user.role === 'admin' ? 'admin' : 'user')
    setIsActive(Boolean(user.is_active))
    setLocalError('')
  }, [isOpen, user])

  if (!user) return null

  const handleSubmit = (event) => {
    event.preventDefault()
    if (name.trim().length < 2) {
      setLocalError('Informe o nome completo.')
      return
    }
    if (!email.trim() || !email.includes('@')) {
      setLocalError('Informe um e-mail válido.')
      return
    }
    setLocalError('')
    const trimmedPhone = whatsapp.trim()
    onSubmit(user.id, {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      whatsapp: trimmedPhone ? `${ddi} ${trimmedPhone}` : null,
      role,
      is_active: isActive,
    })
  }

  return (
    <ModalShell
      isOpen={isOpen}
      size="sm"
      title="Editar usuário"
      onClose={submitting ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={submitting}>
            Cancelar
          </button>
          <button type="submit" form="edit-user-form" className="btn btn-primary" disabled={submitting}>
            {submitting && <Loader2 size={15} className="spin" />}
            Salvar alterações
          </button>
        </>
      }
    >
      <form id="edit-user-form" autoComplete="off" onSubmit={handleSubmit}>
        {localError && (
          <div className="login-error" role="alert" style={{ marginBottom: 14 }}>
            {localError}
          </div>
        )}

        <div className="form-group">
          <label className="form-label" htmlFor="edit-user-name">
            Nome
          </label>
          <input
            id="edit-user-name"
            name="editar_usuario_nome"
            type="text"
            className="input"
            autoComplete="off"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="edit-user-email">
            E-mail
          </label>
          <input
            id="edit-user-email"
            name="editar_usuario_email"
            type="email"
            className="input"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="edit-user-whatsapp">
            WhatsApp (DDI + DDD e número)
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <DdiSelect value={ddi} onChange={setDdi} />
            <input
              id="edit-user-whatsapp"
              name="editar_usuario_whatsapp"
              type="tel"
              className="input"
              autoComplete="off"
              placeholder="(11) 99999-9999"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
            />
          </div>
        </div>

        <div className="form-row">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="edit-user-role">
              Cargo / Acesso
            </label>
            <select
              id="edit-user-role"
              name="editar_usuario_cargo"
              className="select"
              style={{ width: '100%' }}
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="user">Usuário</option>
              <option value="admin">Admin</option>
            </select>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <span className="form-label">Status</span>
            <label className="toggle-row" style={{ padding: '8px 10px' }}>
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
              />
              {isActive ? 'Ativo' : 'Inativo'}
            </label>
          </div>
        </div>
      </form>
    </ModalShell>
  )
}

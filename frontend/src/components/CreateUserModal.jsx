import React, { useEffect, useState } from 'react'
import { Copy, Eye, EyeOff, Loader2, RefreshCw } from 'lucide-react'
import { DdiSelect } from './DdiSelect'
import { ModalShell } from './ModalShell'

function generateRandomPassword(length = 14) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghijkmnopqrstuvwxyz'
  const digits = '23456789'
  const special = '@#!$%&*'
  const all = upper + lower + digits + special

  const pick = (pool) => {
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      const arr = new Uint32Array(1)
      window.crypto.getRandomValues(arr)
      return pool[arr[0] % pool.length]
    }
    return pool[Math.floor(Math.random() * pool.length)]
  }

  const chars = [pick(upper), pick(lower), pick(digits), pick(special)]
  while (chars.length < length) {
    chars.push(pick(all))
  }
  // Embaralha
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

function getPasswordError(value) {
  if (value.length < 12) return 'A senha deve ter pelo menos 12 caracteres.'
  if (!/[A-Z]/.test(value)) return 'A senha deve conter pelo menos uma letra maiúscula.'
  if (!/[a-z]/.test(value)) return 'A senha deve conter pelo menos uma letra minúscula.'
  if (!/\d/.test(value)) return 'A senha deve conter pelo menos um número.'
  if (!/[^A-Za-z0-9]/.test(value)) return 'A senha deve conter pelo menos um caractere especial.'
  return ''
}

export function CreateUserModal({
  isOpen,
  submitting = false,
  onClose,
  onSubmit,
  showToast,
}) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [ddi, setDdi] = useState('+55')
  const [whatsapp, setWhatsapp] = useState('')
  const [role, setRole] = useState('user')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [unlockedAutofill, setUnlockedAutofill] = useState(false)
  const [localError, setLocalError] = useState('')

  useEffect(() => {
    if (!isOpen) return
    setName('')
    setEmail('')
    setDdi('+55')
    setWhatsapp('')
    setRole('user')
    setPassword('')
    setShowPassword(false)
    setUnlockedAutofill(false)
    setLocalError('')
  }, [isOpen])

  const handleCopyPassword = async () => {
    if (!password) return
    try {
      await navigator.clipboard.writeText(password)
      showToast?.('Senha copiada para a área de transferência.', 'success')
    } catch {
      showToast?.('Não foi possível copiar automaticamente.', 'error')
    }
  }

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
    const pwdError = getPasswordError(password)
    if (pwdError) {
      setLocalError(pwdError)
      return
    }
    setLocalError('')
    const trimmedPhone = whatsapp.trim()
    onSubmit({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      whatsapp: trimmedPhone ? `${ddi} ${trimmedPhone}` : null,
      role,
      password,
    })
  }

  return (
    <ModalShell
      isOpen={isOpen}
      size="sm"
      title="Criar usuário"
      onClose={submitting ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={submitting}>
            Cancelar
          </button>
          <button type="submit" form="create-user-form" className="btn btn-primary" disabled={submitting}>
            {submitting && <Loader2 size={15} className="spin" />}
            Criar usuário
          </button>
        </>
      }
    >
      <form id="create-user-form" autoComplete="off" onSubmit={handleSubmit}>
        {localError && (
          <div className="login-error" role="alert" style={{ marginBottom: 14 }}>
            {localError}
          </div>
        )}

        <div className="form-group">
          <label className="form-label" htmlFor="new-user-name">
            Nome
          </label>
          <input
            id="new-user-name"
            name="novo_usuario_nome"
            type="text"
            className="input"
            autoComplete="off"
            placeholder="Ex.: João Silva"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="new-user-email">
            E-mail
          </label>
          <input
            id="new-user-email"
            name="novo_usuario_email"
            type="email"
            className="input"
            autoComplete="off"
            readOnly={!unlockedAutofill}
            onFocus={() => setUnlockedAutofill(true)}
            placeholder="joao@empresa.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="new-user-whatsapp">
            WhatsApp (DDI + DDD e número)
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <DdiSelect value={ddi} onChange={setDdi} />
            <input
              id="new-user-whatsapp"
              name="novo_usuario_whatsapp"
              type="tel"
              className="input"
              autoComplete="off"
              placeholder="(11) 99999-9999"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
            />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="new-user-role">
            Cargo / Acesso
          </label>
          <select
            id="new-user-role"
            name="novo_usuario_cargo"
            className="select"
            style={{ width: '100%' }}
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            <option value="user">Usuário</option>
            <option value="admin">Admin</option>
          </select>
        </div>

        <div className="form-group" style={{ marginBottom: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <label className="form-label" htmlFor="new-user-password" style={{ marginBottom: 0 }}>
              Senha
            </label>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ padding: '4px 8px', fontSize: 12 }}
                onClick={() => {
                  setPassword(generateRandomPassword(14))
                  setShowPassword(true)
                  setLocalError('')
                }}
              >
                <RefreshCw size={12} />
                Gerar
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ padding: '4px 8px', fontSize: 12 }}
                onClick={handleCopyPassword}
                disabled={!password}
              >
                <Copy size={12} />
                Copiar
              </button>
            </div>
          </div>

          <div className="password-field">
            <input
              id="new-user-password"
              name="novo_usuario_senha"
              type={showPassword ? 'text' : 'password'}
              className="input"
              autoComplete="new-password"
              readOnly={!unlockedAutofill}
              onFocus={() => setUnlockedAutofill(true)}
              placeholder="Mín. 12 caracteres (Aa, 0-9 e especial)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          <small style={{ display: 'block', marginTop: 5, fontSize: 11.5, color: '#64748b' }}>
            Mínimo 12 caracteres, com maiúscula, minúscula, número e caractere especial (hash Argon2id).
          </small>
        </div>
      </form>
    </ModalShell>
  )
}

import React, { useEffect, useState } from 'react'
import { CheckCircle2, Eye, EyeOff, Loader2, ScrollText } from 'lucide-react'
import { api } from '../api/client'

function getPasswordError(value) {
  if (value.length < 12) return 'A senha deve ter pelo menos 12 caracteres.'
  if (!/[A-Z]/.test(value)) return 'A senha deve conter pelo menos uma letra maiúscula.'
  if (!/[a-z]/.test(value)) return 'A senha deve conter pelo menos uma letra minúscula.'
  if (!/\d/.test(value)) return 'A senha deve conter pelo menos um número.'
  if (!/[^A-Za-z0-9]/.test(value)) return 'A senha deve conter pelo menos um caractere especial.'
  return ''
}

export function ResetPasswordPage({ token }) {
  const [validating, setValidating] = useState(true)
  const [tokenError, setTokenError] = useState('')
  const [targetUser, setTargetUser] = useState(null)

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [done, setDone] = useState(false)

  useEffect(() => {
    if (!token) {
      setTokenError('Token de redefinição ausente. Solicite um novo link ao administrador.')
      setValidating(false)
      return
    }
    let mounted = true
    api
      .validateResetToken(token)
      .then((data) => {
        if (mounted) setTargetUser(data)
      })
      .catch((err) => {
        if (mounted) setTokenError(err.message || 'Link inválido ou expirado.')
      })
      .finally(() => {
        if (mounted) setValidating(false)
      })
    return () => {
      mounted = false
    }
  }, [token])

  const handleGoToLogin = () => {
    window.history.pushState({}, '', '/')
    window.location.href = '/'
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const pwdErr = getPasswordError(password)
    if (pwdErr) {
      setFormError(pwdErr)
      return
    }
    if (password !== confirmPassword) {
      setFormError('As duas senhas digitadas não coincidem.')
      return
    }
    setFormError('')
    setSubmitting(true)
    try {
      await api.confirmResetPassword(token, password, confirmPassword)
      setDone(true)
    } catch (err) {
      setFormError(err.message || 'Não foi possível redefinir a senha.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="login-shell">
      <div className="login-left">
        <div className="login-card">
          <div className="brand" style={{ marginBottom: 32 }}>
            <div className="brand-icon">
              <ScrollText size={20} />
            </div>
            <span className="brand-name" style={{ fontSize: 22 }}>
              RoteiroFlow
            </span>
          </div>

          {validating ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#64748b' }}>
              <Loader2 size={18} className="spin" />
              Validando link de redefinição...
            </div>
          ) : done ? (
            <div>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 12,
                  background: '#dcfce7',
                  color: '#15803d',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 18,
                }}
              >
                <CheckCircle2 size={26} />
              </div>
              <h1 className="login-title">Senha alterada!</h1>
              <p className="login-subtitle">
                Sua nova senha foi salva com segurança. Você já pode acessar o painel.
              </p>
              <button type="button" className="btn btn-primary login-submit" onClick={handleGoToLogin}>
                Ir para o login
              </button>
            </div>
          ) : tokenError ? (
            <div>
              <h1 className="login-title">Link expirado</h1>
              <div className="login-error" role="alert" style={{ marginTop: 14 }}>
                {tokenError}
              </div>
              <button type="button" className="btn btn-outline login-submit" onClick={handleGoToLogin}>
                Voltar para o login
              </button>
            </div>
          ) : (
            <>
              <h1 className="login-title">Criar nova senha</h1>
              <p className="login-subtitle">
                Olá, <strong>{targetUser?.name}</strong> ({targetUser?.email}). Digite sua nova senha duas vezes para confirmar.
              </p>

              {formError && (
                <div className="login-error" role="alert">
                  {formError}
                </div>
              )}

              <form autoComplete="off" onSubmit={handleSubmit}>
                <div className="form-group">
                  <label className="form-label" htmlFor="reset-page-password">
                    Nova senha
                  </label>
                  <div className="password-field">
                    <input
                      id="reset-page-password"
                      name="nova_senha"
                      type={showPwd ? 'text' : 'password'}
                      className="input login-input"
                      autoComplete="new-password"
                      placeholder="Mín. 12 caracteres (Aa, 0-9 e especial)"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={submitting}
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowPwd((p) => !p)}
                      aria-label={showPwd ? 'Ocultar nova senha' : 'Mostrar nova senha'}
                    >
                      {showPwd ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="reset-page-confirm">
                    Confirmar nova senha
                  </label>
                  <div className="password-field">
                    <input
                      id="reset-page-confirm"
                      name="confirmar_nova_senha"
                      type={showConfirm ? 'text' : 'password'}
                      className="input login-input"
                      autoComplete="new-password"
                      placeholder="Repita a nova senha"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      disabled={submitting}
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowConfirm((p) => !p)}
                      aria-label={showConfirm ? 'Ocultar confirmação' : 'Mostrar confirmação'}
                    >
                      {showConfirm ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                  <small style={{ display: 'block', marginTop: 6, fontSize: 11.5, color: '#64748b' }}>
                    Mínimo 12 caracteres, com maiúscula, minúscula, número e caractere especial (hash Argon2id).
                  </small>
                </div>

                <button type="submit" className="btn btn-primary login-submit" disabled={submitting}>
                  {submitting && <Loader2 size={16} className="spin" />}
                  {submitting ? 'Salvando...' : 'Confirmar nova senha'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      <div className="login-right" aria-hidden="true">
        <img
          src="/login-3d.jpg"
          alt="Ilustração 3D do RoteiroFlow"
          className="login-artwork"
        />
      </div>
    </div>
  )
}

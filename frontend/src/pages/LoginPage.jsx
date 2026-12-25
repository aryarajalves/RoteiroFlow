import React, { useState } from 'react'
import { Eye, EyeOff, Loader2, ScrollText } from 'lucide-react'
import { api, setStoredToken } from '../api/client'

export function LoginPage({ onLoginSuccess }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!email.trim() || !password) {
      setError('Preencha seu e-mail e sua senha.')
      return
    }
    setError('')
    setLoading(true)
    try {
      const data = await api.login(email.trim(), password)
      setStoredToken(data.access_token)
      onLoginSuccess(data.user)
    } catch (err) {
      setError(err.message || 'E-mail ou senha inválidos.')
    } finally {
      setLoading(false)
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

          <h1 className="login-title">Bem-vindo de volta</h1>
          <p className="login-subtitle">
            Acesse o painel para enviar, revisar e aprovar seus roteiros com rapidez.
          </p>

          {error && (
            <div className="login-error" role="alert">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="login-email">
                E-mail
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                className="input login-input"
                placeholder="admin@roteiroflow.local"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="login-password">
                Senha
              </label>
              <div className="password-field">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  className="input login-input"
                  placeholder="Digite sua senha"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary login-submit"
              disabled={loading}
            >
              {loading && <Loader2 size={16} className="spin" />}
              {loading ? 'Entrando...' : 'Entrar'}
            </button>
          </form>
        </div>
      </div>

      <div className="login-right" aria-hidden="true">
        <img
          src="/login-3d.jpg"
          alt="Ilustração 3D do fluxo de aprovação de roteiros"
          className="login-artwork"
        />
      </div>
    </div>
  )
}

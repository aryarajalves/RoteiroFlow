const TOKEN_KEY = 'rf_access_token'
let unauthorizedHandler = null

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn
}

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token)
    } else {
      localStorage.removeItem(TOKEN_KEY)
    }
  } catch {
    // ignore storage errors
  }
}

async function request(path, options = {}) {
  const isFormData = options.body instanceof FormData
  const token = getStoredToken()
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  const res = await fetch(path, { credentials: 'include', ...options, headers })
  const data = await res.json().catch(() => ({}))

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/login') && unauthorizedHandler) {
      unauthorizedHandler()
    }
    throw new Error(data.detail || `Erro na requisição (${res.status}).`)
  }
  return data
}

export const api = {
  login: (email, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: () =>
    request('/api/auth/logout', {
      method: 'POST',
    }),

  me: () => request('/api/auth/me'),

  listScripts: ({ page = 1, limit = 20, search = '', status = 'all', urgentOnly = false } = {}) => {
    const params = new URLSearchParams()
    params.set('page', String(page))
    params.set('limit', String(limit))
    if (search.trim()) params.set('search', search.trim())
    if (status && status !== 'all') params.set('status', status)
    if (urgentOnly) params.set('urgent_only', 'true')
    return request(`/api/scripts?${params.toString()}`)
  },

  getScript: (id) => request(`/api/scripts/${id}`),

  createScript: (payload) =>
    request('/api/scripts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateScript: (id, payload) =>
    request(`/api/scripts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  expertEditScript: (id, payload) =>
    request(`/api/scripts/${id}/expert-edit`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  approveScript: (id, approvedBy = 'expert') =>
    request(`/api/scripts/${id}/approve?approved_by=${encodeURIComponent(approvedBy)}`, {
      method: 'POST',
    }),

  publishScript: (id) =>
    request(`/api/scripts/${id}/publish`, {
      method: 'POST',
    }),

  changeScriptStatus: (id, status, feedbackNote = null) =>
    request(`/api/scripts/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, feedback_note: feedbackNote }),
    }),

  requestChanges: (id, feedbackNote) =>
    request(`/api/scripts/${id}/request-changes`, {
      method: 'POST',
      body: JSON.stringify({ feedback_note: feedbackNote || null }),
    }),

  rejectScript: (id, feedbackNote) =>
    request(`/api/scripts/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ feedback_note: feedbackNote || null }),
    }),

  deleteScript: (id) => request(`/api/scripts/${id}`, { method: 'DELETE' }),

  bulkDeleteScripts: (ids) =>
    request('/api/scripts/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),

  uploadImages: (scriptId, files) => {
    const formData = new FormData()
    files.forEach((file) => formData.append('files', file))
    return request(`/api/scripts/${scriptId}/images`, {
      method: 'POST',
      body: formData,
    })
  },

  deleteImage: (scriptId, imageId) =>
    request(`/api/scripts/${scriptId}/images/${imageId}`, { method: 'DELETE' }),

  getWebhookSettings: () => request('/api/settings/webhook'),

  updateWebhookSettings: (payload) =>
    request('/api/settings/webhook', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  testWebhook: () => request('/api/settings/webhook/test', { method: 'POST' }),

  listWebhookLogs: (page = 1, limit = 20) =>
    request(`/api/settings/webhook/logs?page=${page}&limit=${limit}`),

  listUsers: ({ page = 1, limit = 5, search = '', role = 'all' } = {}) => {
    const params = new URLSearchParams()
    params.set('page', String(page))
    params.set('limit', String(limit))
    if (search.trim()) params.set('search', search.trim())
    if (role && role !== 'all') params.set('role', role)
    return request(`/api/users?${params.toString()}`)
  },

  createUser: (payload) =>
    request('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUser: (id, payload) =>
    request(`/api/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  resetUserPassword: (id, password) =>
    request(`/api/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),

  generateResetPasswordLink: (id) =>
    request(`/api/users/${id}/reset-password-link`, {
      method: 'POST',
    }),

  validateResetToken: (token) =>
    request(`/api/auth/reset-password/validate?token=${encodeURIComponent(token)}`),

  confirmResetPassword: (token, password, confirmPassword) =>
    request('/api/auth/reset-password/confirm', {
      method: 'POST',
      body: JSON.stringify({ token, password, confirm_password: confirmPassword }),
    }),

  deleteUser: (id) => request(`/api/users/${id}`, { method: 'DELETE' }),

  getMcpInfo: () => request('/api/mcp/info'),

  listMcpTokens: (page = 1, limit = 20) =>
    request(`/api/mcp/tokens?page=${page}&limit=${limit}`),

  createMcpToken: (payload) =>
    request('/api/mcp/tokens', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteMcpToken: (id) => request(`/api/mcp/tokens/${id}`, { method: 'DELETE' }),
}

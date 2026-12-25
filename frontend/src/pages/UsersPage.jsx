import React, { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  KeyRound,
  Loader2,
  Pencil,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react'
import { api } from '../api/client'
import { ConfirmModal } from '../components/ConfirmModal'
import { CreateUserModal } from '../components/CreateUserModal'
import { EditUserModal } from '../components/EditUserModal'
import { ResetPasswordModal } from '../components/ResetPasswordModal'
import { formatDateBR } from '../components/StatusBadge'

const ROLE_META = {
  super_admin: { label: 'SUPER ADMIN', bg: '#ede9fe', color: '#6d28d9' },
  admin: { label: 'ADMIN', bg: '#dbeafe', color: '#1d4ed8' },
  expert: { label: 'EXPERT', bg: '#ffedd5', color: '#c2410c' },
  user: { label: 'USUÁRIO', bg: '#f1f5f9', color: '#334155' },
}

export function UsersPage({ currentUser, showToast }) {
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(5)
  const [totalPages, setTotalPages] = useState(1)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [loading, setLoading] = useState(true)

  const [createOpen, setCreateOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [editTarget, setEditTarget] = useState(null)
  const [editing, setEditing] = useState(false)
  const [resetTarget, setResetTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.listUsers({ page, limit, search, role: roleFilter })
      setItems(res.items || [])
      setTotal(res.total || 0)
      setTotalPages(res.total_pages || 1)
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setLoading(false)
    }
  }, [page, limit, search, roleFilter, showToast])

  useEffect(() => {
    fetchUsers()
  }, [fetchUsers])

  const handleCreateUser = async (payload) => {
    setCreating(true)
    try {
      await api.createUser(payload)
      setCreateOpen(false)
      showToast('Usuário criado com sucesso!', 'success')
      setPage(1)
      await fetchUsers()
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setCreating(false)
    }
  }

  const handleUpdateUser = async (userId, payload) => {
    setEditing(true)
    try {
      await api.updateUser(userId, payload)
      setEditTarget(null)
      showToast('Usuário atualizado com sucesso!', 'success')
      await fetchUsers()
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setEditing(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await api.deleteUser(deleteTarget.id)
      setDeleteTarget(null)
      showToast('Usuário excluído com sucesso.', 'success')
      await fetchUsers()
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setDeleting(false)
    }
  }

  const startIndex = total === 0 ? 0 : (page - 1) * limit + 1
  const endIndex = Math.min(page * limit, total)

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Gestão de Usuários</h1>
        <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
          <UserPlus size={16} />
          Criar Usuário
        </button>
      </div>

      <div className="tabs" style={{ marginBottom: 18 }}>
        <button type="button" className="tab-btn active">
          <Users size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          Usuários Ativos
        </button>
      </div>

      <div className="filters-bar">
        <div className="search-box" style={{ maxWidth: 520 }}>
          <Search size={15} />
          <input
            type="text"
            className="input"
            autoComplete="off"
            placeholder="Buscar por nome ou email..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
          />
        </div>

        <select
          className="select"
          aria-label="Filtrar por cargo"
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value)
            setPage(1)
          }}
        >
          <option value="all">Todos os Cargos</option>
          <option value="super_admin">Super Admin</option>
          <option value="admin">Admin</option>
          <option value="user">Usuário</option>
        </select>
      </div>

      <div className="card">
        {loading ? (
          <div className="empty-state">
            <Loader2 size={26} className="spin" style={{ color: '#0284c7' }} />
            <p style={{ marginTop: 12, marginBottom: 0 }}>Carregando usuários...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <Users size={34} style={{ color: '#94a3b8' }} />
            <h3>Nenhum usuário encontrado</h3>
            <p>Clique em Criar Usuário para cadastrar um novo acesso.</p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="logs-table">
              <thead>
                <tr>
                  <th>Nome / E-mail</th>
                  <th>Cargo</th>
                  <th>Criado em</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {items.map((user) => {
                  const roleMeta = ROLE_META[user.role] || ROLE_META.user
                  const isSelf = user.id === currentUser?.id
                  const canDelete = !isSelf && user.role !== 'super_admin'
                  const [datePart, timePart] = String(user.created_at || '').split('T')
                  return (
                    <tr key={user.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <Shield size={16} style={{ color: user.role === 'super_admin' ? '#6d28d9' : '#94a3b8', flexShrink: 0 }} />
                          <div>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>{user.name}</div>
                            <div style={{ fontSize: 12.5, color: '#64748b' }}>{user.email}</div>
                            {user.whatsapp && (
                              <div style={{ fontSize: 12, color: '#94a3b8' }}>{user.whatsapp}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span
                          className="badge"
                          style={{ background: roleMeta.bg, color: roleMeta.color }}
                        >
                          {roleMeta.label}
                        </span>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>{formatDateBR(datePart)}</div>
                        {timePart && (
                          <div style={{ fontSize: 12, color: '#64748b', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <Clock size={11} />
                            {timePart.slice(0, 5)}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${user.is_active ? 'badge-approved' : 'badge-rejected'}`}>
                          <CheckCircle2 size={11} />
                          {user.is_active ? 'ATIVO' : 'INATIVO'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {user.role !== 'super_admin' ? (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <button
                              type="button"
                              className="modal-close"
                              title="Editar usuário"
                              aria-label={`Editar ${user.name}`}
                              onClick={() => setEditTarget(user)}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              className="modal-close"
                              title="Redefinir senha"
                              aria-label={`Redefinir senha de ${user.name}`}
                              onClick={() => setResetTarget(user)}
                            >
                              <KeyRound size={15} />
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                className="btn-icon-danger"
                                title="Excluir usuário"
                                aria-label={`Excluir ${user.name}`}
                                onClick={() => setDeleteTarget(user)}
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                          </div>
                        ) : (
                          <span style={{ fontSize: 12, color: '#94a3b8' }}>—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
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
              disabled={page <= 1}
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
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Próxima
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      <CreateUserModal
        isOpen={createOpen}
        submitting={creating}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreateUser}
        showToast={showToast}
      />

      <EditUserModal
        isOpen={Boolean(editTarget)}
        user={editTarget}
        submitting={editing}
        onClose={() => setEditTarget(null)}
        onSubmit={handleUpdateUser}
      />

      <ResetPasswordModal
        isOpen={Boolean(resetTarget)}
        user={resetTarget}
        onClose={() => setResetTarget(null)}
        showToast={showToast}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        loading={deleting}
        title="Excluir usuário"
        message={`Tem certeza que deseja excluir o usuário "${deleteTarget?.name || ''}" (${deleteTarget?.email || ''})? Esta ação não pode ser desfeita.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}

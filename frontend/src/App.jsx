import React, { useCallback, useEffect, useState } from 'react'
import { FileText, Loader2, LogOut, Plus, ScrollText, Settings, Users } from 'lucide-react'
import { api, setStoredToken, setUnauthorizedHandler } from './api/client'
import { ConfirmModal } from './components/ConfirmModal'
import { ScriptDetailModal } from './components/ScriptDetailModal'
import { ScriptFormModal } from './components/ScriptFormModal'
import { getStatusLabel } from './components/StatusBadge'
import { ToastContainer } from './components/Toast'
import { LoginPage } from './pages/LoginPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { ScriptsPage } from './pages/ScriptsPage'
import { SettingsPage } from './pages/SettingsPage'
import { UsersPage } from './pages/UsersPage'

const ACTIVE_PAGE_KEY = 'rf_active_page'
const VALID_PAGES = new Set(['scripts', 'settings', 'users'])

function getInitialActivePage() {
  try {
    const saved = localStorage.getItem(ACTIVE_PAGE_KEY)
    return VALID_PAGES.has(saved) ? saved : 'scripts'
  } catch {
    return 'scripts'
  }
}

export default function App() {
  const [authChecking, setAuthChecking] = useState(true)
  const [currentUser, setCurrentUser] = useState(null)

  const [activePage, setActivePageState] = useState(getInitialActivePage)
  const role = currentUser?.role === 'expert' ? 'expert' : 'creator'

  const setActivePage = useCallback((pageName) => {
    const safePage = VALID_PAGES.has(pageName) ? pageName : 'scripts'
    setActivePageState(safePage)
    try {
      localStorage.setItem(ACTIVE_PAGE_KEY, safePage)
    } catch {
      // ignora erro de storage
    }
  }, [])

  const [scriptsData, setScriptsData] = useState({
    items: [],
    total: 0,
    page: 1,
    limit: 20,
    total_pages: 1,
  })
  const [loadingList, setLoadingList] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [urgentOnly, setUrgentOnly] = useState(false)
  const [page, setPage] = useState(1)
  const [selectedIds, setSelectedIds] = useState([])

  const [formOpen, setFormOpen] = useState(false)
  const [editingScript, setEditingScript] = useState(null)
  const [submittingForm, setSubmittingForm] = useState(false)

  const [detailOpen, setDetailOpen] = useState(false)
  const [detailScript, setDetailScript] = useState(null)
  const [loadingAction, setLoadingAction] = useState(false)

  const [confirmState, setConfirmState] = useState({
    isOpen: false,
    mode: null, // 'single' | 'bulk'
    target: null,
    loading: false,
  })
  const [logoutModalOpen, setLogoutModalOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [actionConfirm, setActionConfirm] = useState({
    isOpen: false,
    type: null, // 'publish' | 'approve' | 'expert_edit' | 'request_changes' | 'reject'
    script: null,
    payload: null,
    loading: false,
  })

  const [toasts, setToasts] = useState([])

  const showToast = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random()}`
    setToasts((prev) => [...prev, { id, message, type }])
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 4000)
  }, [])

  const fetchScripts = useCallback(async () => {
    setLoadingList(true)
    try {
      const res = await api.listScripts({
        page,
        limit: 20,
        search,
        status: statusFilter,
        urgentOnly,
      })
      setScriptsData(res)
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setLoadingList(false)
    }
  }, [page, search, statusFilter, urgentOnly, showToast])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setStoredToken('')
      setCurrentUser(null)
    })
    let mounted = true
    api
      .me()
      .then((user) => {
        if (!mounted) return
        setCurrentUser(user)
        if (!['super_admin', 'admin'].includes(user?.role)) {
          setActivePageState((prev) => (prev === 'users' ? 'scripts' : prev))
        }
      })
      .catch(() => {
        if (mounted) {
          setStoredToken('')
          setCurrentUser(null)
        }
      })
      .finally(() => {
        if (mounted) setAuthChecking(false)
      })
    return () => {
      mounted = false
      setUnauthorizedHandler(null)
    }
  }, [])

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await api.logout()
    } catch {
      // ignora erro de logout e limpa sessão local mesmo assim
    } finally {
      setLoggingOut(false)
      setLogoutModalOpen(false)
    }
    setStoredToken('')
    setCurrentUser(null)
    setDetailOpen(false)
    setDetailScript(null)
    setFormOpen(false)
    setEditingScript(null)
    setSelectedIds([])
    setActivePage('scripts')
    try {
      localStorage.removeItem(ACTIVE_PAGE_KEY)
    } catch {
      // ignora erro de storage
    }
  }

  useEffect(() => {
    if (currentUser && activePage === 'scripts') {
      fetchScripts()
    }
  }, [currentUser, activePage, fetchScripts])

  const openDetail = async (scriptId) => {
    try {
      const detail = await api.getScript(scriptId)
      setDetailScript(detail)
      setDetailOpen(true)
    } catch (err) {
      showToast(err.message, 'error')
    }
  }

  const handleOpenNew = () => {
    setEditingScript(null)
    setFormOpen(true)
  }

  const handleOpenCreatorEdit = (script) => {
    setDetailOpen(false)
    setEditingScript(script)
    setFormOpen(true)
  }

  const handleSubmitForm = async (formData) => {
    setSubmittingForm(true)
    try {
      let saved
      if (editingScript) {
        saved = await api.updateScript(editingScript.id, {
          title: formData.title,
          body: formData.body,
          publish_date: formData.publish_date,
          is_urgent: formData.is_urgent,
          resend_to_expert: formData.resend_to_expert,
        })
      } else {
        saved = await api.createScript({
          title: formData.title,
          body: formData.body,
          publish_date: formData.publish_date,
          is_urgent: formData.is_urgent,
        })
      }

      if (formData.files?.length > 0) {
        await api.uploadImages(saved.id, formData.files)
      }

      setFormOpen(false)
      setEditingScript(null)
      showToast(
        editingScript ? 'Roteiro atualizado com sucesso.' : 'Roteiro enviado para aprovação!',
        'success',
      )
      await fetchScripts()
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setSubmittingForm(false)
    }
  }

  const handleDeleteExistingImage = async (img) => {
    if (!editingScript) return
    try {
      await api.deleteImage(editingScript.id, img.id)
      const updated = await api.getScript(editingScript.id)
      setEditingScript(updated)
      showToast('Imagem removida.', 'success')
      fetchScripts()
    } catch (err) {
      showToast(err.message, 'error')
    }
  }

  const requestApprove = (script, approvedBy) => {
    setActionConfirm({
      isOpen: true,
      type: 'approve',
      script,
      payload: { approvedBy },
      loading: false,
    })
  }

  const requestPublish = (script) => {
    setActionConfirm({
      isOpen: true,
      type: 'publish',
      script,
      payload: null,
      loading: false,
    })
  }

  const requestExpertEdit = (payload) => {
    if (!detailScript) return
    setActionConfirm({
      isOpen: true,
      type: 'expert_edit',
      script: detailScript,
      payload,
      loading: false,
    })
  }

  const requestChangesConfirm = (script, note) => {
    setActionConfirm({
      isOpen: true,
      type: 'request_changes',
      script,
      payload: { note },
      loading: false,
    })
  }

  const requestRejectConfirm = (script, note) => {
    setActionConfirm({
      isOpen: true,
      type: 'reject',
      script,
      payload: { note },
      loading: false,
    })
  }

  const requestChangeStatus = (script, targetStatus) => {
    setActionConfirm({
      isOpen: true,
      type: 'change_status',
      script,
      payload: { targetStatus },
      loading: false,
    })
  }

  const handleConfirmAction = async () => {
    const { type, script, payload } = actionConfirm
    if (!script || !type) return
    setActionConfirm((prev) => ({ ...prev, loading: true }))
    setLoadingAction(true)
    try {
      let updated = null
      if (type === 'approve') {
        updated = await api.approveScript(script.id, payload?.approvedBy || 'expert')
        showToast('Roteiro aprovado! Disparo ao OpenBot registrado.', 'success')
      } else if (type === 'publish') {
        updated = await api.publishScript(script.id)
        showToast('Roteiro marcado como publicado!', 'success')
      } else if (type === 'change_status') {
        updated = await api.changeScriptStatus(script.id, payload.targetStatus)
        showToast(`Status alterado para "${getStatusLabel(payload.targetStatus)}".`, 'success')
      } else if (type === 'expert_edit') {
        updated = await api.expertEditScript(script.id, payload)
        showToast('Edição salva! Ela voltou para o Criador revisar.', 'success')
      } else if (type === 'request_changes') {
        updated = await api.requestChanges(script.id, payload?.note || '')
        showToast('Pedido de ajuste enviado ao Criador.', 'success')
      } else if (type === 'reject') {
        updated = await api.rejectScript(script.id, payload?.note || '')
        showToast('Roteiro marcado como reprovado.', 'success')
      }
      if (updated && detailScript?.id === script.id) {
        setDetailScript(updated)
      }
      setActionConfirm({ isOpen: false, type: null, script: null, payload: null, loading: false })
      await fetchScripts()
    } catch (err) {
      showToast(err.message, 'error')
      setActionConfirm((prev) => ({ ...prev, loading: false }))
    } finally {
      setLoadingAction(false)
    }
  }

  const handleConfirmDelete = async () => {
    setConfirmState((prev) => ({ ...prev, loading: true }))
    try {
      if (confirmState.mode === 'single' && confirmState.target) {
        await api.deleteScript(confirmState.target.id)
        if (detailScript?.id === confirmState.target.id) {
          setDetailOpen(false)
          setDetailScript(null)
        }
        setSelectedIds((prev) => prev.filter((id) => id !== confirmState.target.id))
        showToast('Roteiro excluído com sucesso.', 'success')
      } else if (confirmState.mode === 'bulk') {
        const res = await api.bulkDeleteScripts(selectedIds)
        setSelectedIds([])
        showToast(res.detail, 'success')
      }
      setConfirmState({ isOpen: false, mode: null, target: null, loading: false })
      await fetchScripts()
    } catch (err) {
      showToast(err.message, 'error')
      setConfirmState((prev) => ({ ...prev, loading: false }))
    }
  }

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const toggleSelectAll = () => {
    const visibleIds = scriptsData.items.map((item) => item.id)
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id))
    setSelectedIds(allSelected ? [] : visibleIds)
  }

  if (window.location.pathname === '/redefinir-senha') {
    const token = new URLSearchParams(window.location.search).get('token') || ''
    return <ResetPasswordPage token={token} />
  }

  if (authChecking) {
    return (
      <div className="auth-loading">
        <Loader2 size={20} className="spin" style={{ color: '#0284c7' }} />
        <span>Verificando sessão...</span>
      </div>
    )
  }

  if (!currentUser) {
    return (
      <LoginPage
        onLoginSuccess={(user) => {
          setCurrentUser(user)
          setActivePage('scripts')
        }}
      />
    )
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a
          href="#top"
          className="brand"
          onClick={(e) => {
            e.preventDefault()
            setActivePage('scripts')
          }}
        >
          <div className="brand-icon">
            <ScrollText size={19} />
          </div>
          <span className="brand-name">RoteiroFlow</span>
        </a>

        <div className="topbar-right">
          {activePage !== 'users' && (
            <>
              <button type="button" className="btn btn-primary" onClick={handleOpenNew}>
                <Plus size={16} />
                Novo Roteiro
              </button>
              <div className="topbar-divider" />
            </>
          )}
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setLogoutModalOpen(true)}
            title="Sair do painel"
          >
            <LogOut size={15} />
            Sair
          </button>
        </div>
      </header>

      <div className="app-body">
        <aside className="sidebar">
          <div>
            <div className="sidebar-group">
              <div className="sidebar-group-label">Geral</div>
              <button
                type="button"
                className={`sidebar-item ${activePage === 'scripts' ? 'active' : ''}`}
                onClick={() => setActivePage('scripts')}
              >
                <FileText size={17} />
                Meus roteiros
              </button>
              <button
                type="button"
                className={`sidebar-item ${activePage === 'settings' ? 'active' : ''}`}
                onClick={() => setActivePage('settings')}
              >
                <Settings size={17} />
                Configuração
              </button>
            </div>

            {['super_admin', 'admin'].includes(currentUser?.role) && (
              <div className="sidebar-group">
                <div className="sidebar-group-label">Segurança & Acesso</div>
                <button
                  type="button"
                  className={`sidebar-item ${activePage === 'users' ? 'active' : ''}`}
                  onClick={() => setActivePage('users')}
                >
                  <Users size={17} />
                  Gestão de Usuários
                </button>
              </div>
            )}
          </div>

          <div className="sidebar-footer">
            <div className={`avatar-square ${role === 'expert' ? 'avatar-expert' : 'avatar-creator'}`}>
              {(currentUser?.name || 'S')[0].toUpperCase()}
            </div>
            <div className="sidebar-user-meta">
              <div className="sidebar-user-name">
                {currentUser?.name || 'Super Admin'}
              </div>
              <div className="sidebar-user-desc" title={currentUser?.email}>
                {currentUser?.email}
              </div>
            </div>
          </div>
        </aside>

        <main className="main-content">
          {activePage === 'scripts' ? (
            <ScriptsPage
              items={scriptsData.items}
              total={scriptsData.total}
              page={scriptsData.page}
              limit={scriptsData.limit}
              totalPages={scriptsData.total_pages}
              loading={loadingList}
              search={search}
              statusFilter={statusFilter}
              urgentOnly={urgentOnly}
              selectedIds={selectedIds}
              role={role}
              onSearchChange={(val) => {
                setSearch(val)
                setPage(1)
              }}
              onStatusFilterChange={(val) => {
                setStatusFilter(val)
                setPage(1)
              }}
              onToggleUrgentOnly={() => {
                setUrgentOnly((prev) => !prev)
                setPage(1)
              }}
              onPageChange={setPage}
              onToggleSelect={toggleSelect}
              onToggleSelectAll={toggleSelectAll}
              onOpenNew={handleOpenNew}
              onOpenDetail={openDetail}
              onPublishScript={requestPublish}
              onRequestDeleteOne={(script) =>
                setConfirmState({ isOpen: true, mode: 'single', target: script, loading: false })
              }
              onRequestDeleteBulk={() =>
                setConfirmState({ isOpen: true, mode: 'bulk', target: null, loading: false })
              }
            />
          ) : activePage === 'users' ? (
            <UsersPage currentUser={currentUser} showToast={showToast} />
          ) : (
            <SettingsPage showToast={showToast} />
          )}
        </main>
      </div>

      <ScriptFormModal
        isOpen={formOpen}
        initialScript={editingScript}
        submitting={submittingForm}
        onClose={() => {
          setFormOpen(false)
          setEditingScript(null)
        }}
        onSubmit={handleSubmitForm}
        onDeleteExistingImage={handleDeleteExistingImage}
      />

      <ScriptDetailModal
        isOpen={detailOpen}
        script={detailScript}
        role={role}
        loadingAction={loadingAction}
        onClose={() => {
          setDetailOpen(false)
          setDetailScript(null)
        }}
        onApprove={requestApprove}
        onPublish={requestPublish}
        onChangeStatus={requestChangeStatus}
        onExpertEdit={requestExpertEdit}
        onRequestChanges={requestChangesConfirm}
        onReject={requestRejectConfirm}
        onOpenCreatorEdit={handleOpenCreatorEdit}
        onRequestDelete={(script) =>
          setConfirmState({ isOpen: true, mode: 'single', target: script, loading: false })
        }
      />

      <ConfirmModal
        isOpen={confirmState.isOpen}
        loading={confirmState.loading}
        title={confirmState.mode === 'bulk' ? 'Excluir roteiros selecionados' : 'Excluir roteiro'}
        message={
          confirmState.mode === 'bulk'
            ? `Tem certeza que deseja excluir ${selectedIds.length} roteiro(s) selecionado(s)? Esta ação não pode ser desfeita.`
            : `Tem certeza que deseja excluir o roteiro "${confirmState.target?.title || ''}"? Esta ação não pode ser desfeita.`
        }
        onCancel={() =>
          setConfirmState({ isOpen: false, mode: null, target: null, loading: false })
        }
        onConfirm={handleConfirmDelete}
      />

      <ConfirmModal
        isOpen={actionConfirm.isOpen}
        loading={actionConfirm.loading}
        variant={
          actionConfirm.type === 'approve' || actionConfirm.payload?.targetStatus === 'approved'
            ? 'success'
            : actionConfirm.type === 'publish' ||
                actionConfirm.type === 'expert_edit' ||
                actionConfirm.payload?.targetStatus === 'published'
              ? 'info'
              : 'danger'
        }
        title={
          actionConfirm.type === 'publish'
            ? 'Publicar roteiro'
            : actionConfirm.type === 'approve'
              ? 'Aprovar roteiro'
              : actionConfirm.type === 'change_status'
                ? 'Alterar status do roteiro'
                : actionConfirm.type === 'expert_edit'
                  ? 'Enviar edição ao criador'
                  : actionConfirm.type === 'request_changes'
                    ? 'Solicitar ajuste'
                    : 'Reprovar roteiro'
        }
        message={
          actionConfirm.type === 'publish'
            ? `Tem certeza que deseja marcar o roteiro "${actionConfirm.script?.title || ''}" como publicado?`
            : actionConfirm.type === 'approve'
              ? `Tem certeza que deseja aprovar o roteiro "${actionConfirm.script?.title || ''}"? Ele será enviado ao OpenBot.`
              : actionConfirm.type === 'change_status'
                ? `Tem certeza que deseja alterar o status de "${getStatusLabel(actionConfirm.script?.status)}" para "${getStatusLabel(actionConfirm.payload?.targetStatus)}"?`
                : actionConfirm.type === 'expert_edit'
                  ? `Tem certeza que deseja enviar sua edição do roteiro "${actionConfirm.script?.title || ''}" para revisão do criador?`
                  : actionConfirm.type === 'request_changes'
                    ? `Tem certeza que deseja devolver o roteiro "${actionConfirm.script?.title || ''}" para ajuste do criador?`
                    : `Tem certeza que deseja reprovar o roteiro "${actionConfirm.script?.title || ''}"?`
        }
        confirmLabel={
          actionConfirm.type === 'publish'
            ? 'Confirmar publicação'
            : actionConfirm.type === 'approve'
              ? 'Confirmar aprovação'
              : actionConfirm.type === 'change_status'
                ? 'Confirmar alteração'
                : actionConfirm.type === 'expert_edit'
                  ? 'Enviar edição'
                  : actionConfirm.type === 'request_changes'
                    ? 'Confirmar pedido'
                    : 'Confirmar reprovação'
        }
        onCancel={() =>
          setActionConfirm({ isOpen: false, type: null, script: null, payload: null, loading: false })
        }
        onConfirm={handleConfirmAction}
      />

      <ConfirmModal
        isOpen={logoutModalOpen}
        loading={loggingOut}
        title="Sair do painel"
        message="Tem certeza que deseja sair da sua conta? Você precisará fazer login novamente para acessar o RoteiroFlow."
        confirmLabel="Sair"
        cancelLabel="Cancelar"
        onCancel={() => setLogoutModalOpen(false)}
        onConfirm={handleLogout}
      />

      <ToastContainer toasts={toasts} />
    </div>
  )
}

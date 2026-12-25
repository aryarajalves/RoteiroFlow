import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import App from '../App'
import { DiffViewer } from '../components/DiffViewer'
import { ConfirmModal } from '../components/ConfirmModal'
import { ScriptFormModal } from '../components/ScriptFormModal'
import { ScriptDetailModal } from '../components/ScriptDetailModal'
import { SettingsPage } from '../pages/SettingsPage'
import { UsersPage } from '../pages/UsersPage'
import { ResetPasswordPage } from '../pages/ResetPasswordPage'

describe('DiffViewer', () => {
  it('exibe trechos removidos e adicionados', () => {
    render(
      <DiffViewer
        segments={[
          { kind: 'equal', text: 'Gaste ' },
          { kind: 'removed', text: 'dias' },
          { kind: 'added', text: 'horas' },
        ]}
        summary={{ has_changes: true, added_words: 1, removed_words: 1 }}
      />,
    )
    expect(screen.getByText('dias')).toHaveClass('diff-removed')
    expect(screen.getByText('horas')).toHaveClass('diff-added')
  })
})

describe('ConfirmModal', () => {
  it('tem apenas 1 botão Cancelar e não fecha ao clicar fora', () => {
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    render(
      <ConfirmModal
        isOpen
        message="Excluir item de teste?"
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    )

    expect(screen.getAllByRole('button', { name: 'Cancelar' })).toHaveLength(1)
    expect(screen.queryByLabelText('Fechar janela')).not.toBeInTheDocument()

    // Clicar no backdrop não fecha
    const backdrop = screen.getByRole('dialog')
    fireEvent.click(backdrop)
    expect(onCancel).not.toHaveBeenCalled()

    // ESC fecha
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})

describe('ScriptFormModal', () => {
  it('renderiza miniatura da imagem selecionada antes de enviar', () => {
    const origCreate = URL.createObjectURL
    const origRevoke = URL.revokeObjectURL
    const createMock = vi.fn(() => 'blob:mock-preview-1')
    const revokeMock = vi.fn()
    URL.createObjectURL = createMock
    URL.revokeObjectURL = revokeMock

    try {
      render(
        <ScriptFormModal
          isOpen
          onClose={() => {}}
          onSubmit={() => {}}
        />,
      )

      const fileInput = document.querySelector('input[type="file"]')
      const file = new File(['fake-img'], 'foto-teste.png', { type: 'image/png' })
      fireEvent.change(fileInput, { target: { files: [file] } })

      const img = screen.getByAltText('foto-teste.png')
      expect(img).toBeInTheDocument()
      expect(img).toHaveAttribute('src', 'blob:mock-preview-1')

      fireEvent.click(screen.getByLabelText('Remover foto-teste.png'))
      expect(screen.queryByAltText('foto-teste.png')).not.toBeInTheDocument()
      expect(revokeMock).toHaveBeenCalledWith('blob:mock-preview-1')
    } finally {
      URL.createObjectURL = origCreate
      URL.revokeObjectURL = origRevoke
    }
  })
})

describe('App', () => {
  beforeEach(() => {
    global.fetch = vi.fn((url) => {
      if (String(url) === '/api/auth/me') {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              id: 1,
              name: 'Super Admin',
              email: 'admin@roteiroflow.local',
              role: 'super_admin',
            }),
        })
      }
      if (String(url) === '/api/auth/logout') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ detail: 'Sessão encerrada com sucesso.' }),
        })
      }
      if (String(url).startsWith('/api/scripts?')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              items: [
                {
                  id: 1,
                  title: 'Roteiro Teste Urgente',
                  body_preview: 'Texto de exemplo para avaliação',
                  status: 'pending_approval',
                  is_urgent: true,
                  publish_date: '2026-12-26',
                  has_edits: false,
                  images_count: 1,
                  first_image_url: null,
                  last_edited_by: 'creator',
                  feedback_note: null,
                  created_at: '2026-12-25T10:00:00',
                  updated_at: '2026-12-25T10:00:00',
                  approved_at: null,
                },
              ],
              total: 1,
              page: 1,
              limit: 20,
              total_pages: 1,
              counts_by_status: {},
            }),
        })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })
  })

  it('renderiza marca RoteiroFlow, lista roteiros e permite abrir modal de exclusão', async () => {
    render(<App />)

    await waitFor(() => {
      expect(screen.getByText('RoteiroFlow')).toBeInTheDocument()
    })
    expect(screen.queryByLabelText('Alternar visão')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText('Roteiro Teste Urgente')).toBeInTheDocument()
    })
    expect(screen.getByText('URGENTE')).toBeInTheDocument()

    // Botão lixeira abre ConfirmModal ao invés de deletar direto e trava scroll
    fireEvent.click(screen.getByLabelText('Excluir Roteiro Teste Urgente'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(document.body.style.overflow).toBe('hidden')
    expect(screen.getByText(/Tem certeza que deseja excluir o roteiro/)).toBeInTheDocument()

    // Fechar o modal restaura scroll
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(document.body.style.overflow).toBe('')

    // Clicar em Sair abre pop-up centralizado de confirmação antes de deslogar
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText(/Tem certeza que deseja sair da sua conta/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Cancelar' })).toHaveLength(1)

    // Cancelar mantém o usuário no painel
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('RoteiroFlow')).toBeInTheDocument()

    // Confirmar Sair leva para a tela de login com campos de e-mail, senha e imagem 3D
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }))
    const confirmButtons = screen.getAllByRole('button', { name: 'Sair' })
    fireEvent.click(confirmButtons[confirmButtons.length - 1])
    await waitFor(() => {
      expect(screen.getByText('Bem-vindo de volta')).toBeInTheDocument()
    })
    expect(screen.getByLabelText('E-mail')).toBeInTheDocument()
    expect(screen.getByLabelText('Senha')).toBeInTheDocument()
    expect(screen.getByAltText(/Ilustração 3D/)).toBeInTheDocument()
  })

  it('exibe botão Publicar para roteiros aprovados', async () => {
    global.fetch = vi.fn((url) => {
      if (String(url) === '/api/auth/me') {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              id: 1,
              name: 'Super Admin',
              email: 'admin@roteiroflow.local',
              role: 'super_admin',
            }),
        })
      }
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            items: [
              {
                id: 2,
                title: 'Roteiro Pronto',
                body_preview: 'Já aprovado pelo expert',
                status: 'approved',
                is_urgent: false,
                publish_date: '2026-12-30',
                has_edits: false,
                images_count: 0,
                first_image_url: null,
                last_edited_by: 'creator',
                feedback_note: null,
                created_at: '2026-12-25T10:00:00',
                updated_at: '2026-12-25T10:00:00',
                approved_at: '2026-12-25T11:00:00',
                published_at: null,
              },
            ],
            total: 1,
            page: 1,
            limit: 20,
            total_pages: 1,
            counts_by_status: {},
          }),
      })
    })

    render(<App />)
    await waitFor(() => {
      expect(screen.getByText('Roteiro Pronto')).toBeInTheDocument()
    })
    const publishBtn = screen.getByRole('button', { name: 'Publicar' })
    expect(publishBtn).toBeInTheDocument()

    // Clicar em Publicar deve abrir pop-up de confirmação antes de disparar
    fireEvent.click(publishBtn)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText(/Tem certeza que deseja marcar o roteiro/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirmar publicação' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Cancelar' })).toHaveLength(1)
  })
})

describe('ScriptDetailModal status selector', () => {
  it('permite retroceder status de aprovado para aguardando aprovação via callback', () => {
    const onChangeStatus = vi.fn()
    render(
      <ScriptDetailModal
        isOpen
        role="creator"
        script={{
          id: 9,
          title: 'Carrossel Aprovado',
          body: 'Slide 1',
          original_body: 'Slide 1',
          status: 'approved',
          is_urgent: false,
          publish_date: '2026-12-30',
          has_edits: false,
          created_at: '2026-12-23T11:17:00',
          approved_at: '2026-12-24T11:17:00',
          published_at: null,
          images: [],
          versions: [],
          diff_segments: [],
          diff_summary: { has_changes: false },
        }}
        onClose={() => {}}
        onApprove={() => {}}
        onPublish={() => {}}
        onChangeStatus={onChangeStatus}
        onExpertEdit={() => {}}
        onRequestChanges={() => {}}
        onReject={() => {}}
        onOpenCreatorEdit={() => {}}
        onRequestDelete={() => {}}
      />,
    )

    fireEvent.change(screen.getByLabelText('Status:'), { target: { value: 'pending_approval' } })
    expect(onChangeStatus).toHaveBeenCalledWith(expect.objectContaining({ id: 9 }), 'pending_approval')
  })
})

describe('SettingsPage tabs and events', () => {
  it('divide configuração e histórico paginado em abas e lista eventos selecionáveis', async () => {
    localStorage.removeItem('rf_settings_tab')
    global.fetch = vi.fn((url) => {
      if (String(url) === '/api/settings/webhook') {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              id: 1,
              name: 'OpenBot',
              webhook_url: 'https://example.com/hook',
              has_secret: false,
              secret_preview: '',
              is_enabled: true,
              enabled_events: ['script.approved'],
              available_events: [
                { key: 'script.created', label: 'Roteiro criado' },
                { key: 'script.approved', label: 'Roteiro aprovado' },
              ],
            }),
        })
      }
      if (String(url).startsWith('/api/settings/webhook/logs')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              items: [
                {
                  id: 10,
                  event_type: 'script.approved',
                  target_url: 'https://example.com/hook',
                  response_status: 200,
                  success: true,
                  error_message: null,
                  created_at: '2026-12-25T11:30:00',
                },
              ],
              total: 1,
              page: 1,
              limit: 20,
              total_pages: 1,
            }),
        })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    render(<SettingsPage showToast={() => {}} />)
    await waitFor(() => {
      expect(screen.getByText('Roteiro criado')).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: 'Configuração' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Histórico de disparos/ })).toBeInTheDocument()

    // Alterna para aba de histórico e confirma paginação
    fireEvent.click(screen.getByRole('button', { name: /Histórico de disparos/ }))
    await waitFor(() => {
      expect(screen.getByText('script.approved')).toBeInTheDocument()
    })
    expect(localStorage.getItem('rf_settings_tab')).toBe('logs')
    expect(screen.getByText(/máx\. 20 por página/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled()
  })
})

describe('UsersPage', () => {
  it('lista usuários, abre Criar, Editar e gera link de redefinição apenas para não super_admin', async () => {
    global.fetch = vi.fn((url) => {
      if (String(url).includes('/reset-password-link')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              reset_path: '/redefinir-senha?token=tok_unico_123',
              expires_at: '2026-12-26T12:00:00',
            }),
        })
      }
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            items: [
              {
                id: 1,
                name: 'Super Admin',
                email: 'admin@roteiroflow.local',
                whatsapp: null,
                role: 'super_admin',
                is_active: true,
                created_at: '2026-12-25T10:00:00',
              },
              {
                id: 2,
                name: 'Aryaraj',
                email: 'aryaraj@empresa.com',
                whatsapp: '+55 85988146141',
                role: 'user',
                is_active: true,
                created_at: '2026-12-25T11:00:00',
              },
            ],
            total: 2,
            page: 1,
            limit: 5,
            total_pages: 1,
          }),
      })
    })

    render(
      <UsersPage
        currentUser={{ id: 1, role: 'super_admin', name: 'Super Admin' }}
        showToast={() => {}}
      />,
    )

    await waitFor(() => {
      expect(screen.getByText('admin@roteiroflow.local')).toBeInTheDocument()
      expect(screen.getByText('Aryaraj')).toBeInTheDocument()
    })
    expect(screen.getByText('Usuários Ativos')).toBeInTheDocument()

    // Botão Editar abre modal de edição para Aryaraj (e não existe para Super Admin)
    expect(screen.queryByLabelText('Editar Super Admin')).not.toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Editar Aryaraj'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Nome').value).toBe('Aryaraj')
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    // Botão Redefinir senha gera URL de uso único para enviar ao usuário
    fireEvent.click(screen.getByLabelText('Redefinir senha de Aryaraj'))
    await waitFor(() => {
      expect(screen.getByLabelText('URL de uso único').value).toContain('/redefinir-senha?token=tok_unico_123')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))

    fireEvent.click(screen.getByRole('button', { name: 'Criar Usuário' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Nome')).toBeInTheDocument()
    expect(screen.getByLabelText('E-mail')).toBeInTheDocument()
    expect(screen.getByLabelText('Selecionar DDI')).toBeInTheDocument()
    expect(screen.getByLabelText('WhatsApp (DDI + DDD e número)')).toBeInTheDocument()

    // Dropdown de DDI abre com busca e permite selecionar outro país
    fireEvent.click(screen.getByLabelText('Selecionar DDI'))
    expect(screen.getByPlaceholderText('Buscar país ou DDI...')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: /Portugal/ }))
    expect(screen.getByLabelText('Selecionar DDI').textContent).toContain('+351')

    // Senha deve abrir vazia
    const pwdInput = screen.getByLabelText('Senha')
    expect(pwdInput.value).toBe('')

    // Cargo deve conter apenas Usuário e Admin
    const roleSelect = screen.getByLabelText('Cargo / Acesso')
    const optionLabels = Array.from(roleSelect.options).map((opt) => opt.textContent)
    expect(optionLabels).toEqual(['Usuário', 'Admin'])

    // Botão Gerar cria senha forte >= 12 caracteres
    fireEvent.click(screen.getByRole('button', { name: 'Gerar' }))
    expect(pwdInput.value.length).toBeGreaterThanOrEqual(12)
  })
})

describe('ResetPasswordPage', () => {
  it('valida que as duas senhas precisam coincidir', async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            valid: true,
            name: 'Aryaraj',
            email: 'aryaraj@empresa.com',
            expires_at: '2026-12-26T12:00:00',
          }),
      }),
    )

    render(<ResetPasswordPage token="token_valido_123456" />)
    await waitFor(() => {
      expect(screen.getByText('Criar nova senha')).toBeInTheDocument()
    })

    fireEvent.change(screen.getByLabelText('Nova senha'), {
      target: { value: 'SenhaForte@2026' },
    })
    fireEvent.change(screen.getByLabelText('Confirmar nova senha'), {
      target: { value: 'Diferente@2026' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar nova senha' }))

    expect(screen.getByText('As duas senhas digitadas não coincidem.')).toBeInTheDocument()
  })
})

describe('SettingsPage MCP & Tokens tab', () => {
  it('renderiza aba MCP & Tokens com URL Streamable HTTP e geração de token', async () => {
    localStorage.setItem('rf_settings_tab', 'mcp')
    global.fetch = vi.fn((url) => {
      if (String(url) === '/api/mcp/info') {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              mcp_url: 'http://localhost:8000/mcp',
              transport: 'Streamable HTTP',
              public_app_url_configured: false,
              tools_count: 9,
              available_scopes: [
                { key: 'scripts:read', label: 'Leitura', description: 'Listar e ler roteiros' },
                { key: 'scripts:write', label: 'Criação e edição', description: 'Criar e editar' },
              ],
            }),
        })
      }
      if (String(url).startsWith('/api/mcp/tokens')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ items: [], total: 0, page: 1, limit: 50, total_pages: 1 }),
        })
      }
      if (String(url) === '/api/settings/webhook') {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              id: 1,
              name: 'OpenBot',
              webhook_url: '',
              has_secret: false,
              secret_preview: '',
              is_enabled: true,
              enabled_events: [],
              available_events: [],
            }),
        })
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ items: [], total: 0, page: 1, limit: 20, total_pages: 1 }),
      })
    })

    render(<SettingsPage showToast={() => {}} />)
    await waitFor(() => {
      expect(screen.getByText('Conexão MCP')).toBeInTheDocument()
    })
    expect(screen.getByDisplayValue('http://localhost:8000/mcp')).toBeInTheDocument()
    expect(screen.getByText('Nenhum token de acesso gerado ainda.')).toBeInTheDocument()
    expect(screen.getByLabelText('Tokens por página')).toBeInTheDocument()
    expect(screen.getByText('Página 1 de 1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Gerar token' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Nome do token')).toBeInTheDocument()
    localStorage.removeItem('rf_settings_tab')
  })
})

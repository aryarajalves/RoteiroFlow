import React, { useMemo } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Flame,
  Image as ImageIcon,
  Loader2,
  Plus,
  Rocket,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { StatusBadge, UrgentBadge, formatDateBR } from '../components/StatusBadge'

export function ScriptsPage({
  items,
  total,
  page,
  limit,
  totalPages,
  loading,
  search,
  statusFilter,
  urgentOnly,
  selectedIds,
  role,
  onSearchChange,
  onStatusFilterChange,
  onToggleUrgentOnly,
  onPageChange,
  onToggleSelect,
  onToggleSelectAll,
  onOpenNew,
  onOpenDetail,
  onPublishScript,
  onRequestDeleteOne,
  onRequestDeleteBulk,
}) {
  const allVisibleSelected = useMemo(
    () => items.length > 0 && items.every((item) => selectedIds.includes(item.id)),
    [items, selectedIds],
  )

  const startIndex = total === 0 ? 0 : (page - 1) * limit + 1
  const endIndex = Math.min(page * limit, total)

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Meus roteiros</h1>
        <span className="page-counter">
          {total} {total === 1 ? 'roteiro encontrado' : 'roteiros encontrados'}
        </span>
      </div>

      <div className="filters-bar">
        <div className="search-box">
          <Search size={15} />
          <input
            type="text"
            className="input"
            autoComplete="off"
            placeholder="Buscar por título ou texto..."
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>

        <select
          className="select"
          value={statusFilter}
          onChange={(e) => onStatusFilterChange(e.target.value)}
          aria-label="Filtrar por status"
        >
          <option value="all">Todos os status</option>
          <option value="pending_approval">Aguardando aprovação</option>
          <option value="expert_edited">Edição do expert</option>
          <option value="changes_requested">Ajuste solicitado</option>
          <option value="approved">Aprovado</option>
          <option value="published">Publicado</option>
          <option value="rejected">Reprovado</option>
        </select>

        <button
          type="button"
          className={`urgent-chip ${urgentOnly ? 'active' : ''}`}
          onClick={onToggleUrgentOnly}
        >
          <Flame size={14} />
          Apenas urgentes
        </button>

        {selectedIds.length > 0 && (
          <button
            type="button"
            className="btn btn-danger-outline btn-sm"
            style={{ marginLeft: 'auto' }}
            onClick={onRequestDeleteBulk}
          >
            <Trash2 size={14} />
            Excluir selecionados ({selectedIds.length})
          </button>
        )}
      </div>

      <div className="card">
        <div className="list-header">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={onToggleSelectAll}
              disabled={items.length === 0}
            />
            <span>Selecionar todos</span>
          </label>
          <span style={{ fontSize: 12, color: '#94a3b8' }}>
            Urgentes sempre no topo
          </span>
        </div>

        {loading ? (
          <div className="empty-state">
            <Loader2 size={26} className="spin" style={{ color: '#0284c7' }} />
            <p style={{ marginTop: 12 }}>Carregando roteiros...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <FileText size={34} style={{ color: '#94a3b8' }} />
            <h3>Nenhum roteiro encontrado</h3>
            <p>Crie um novo roteiro ou ajuste os filtros acima para visualizar a fila.</p>
            <button type="button" className="btn btn-primary" onClick={onOpenNew}>
              <Plus size={16} />
              Novo Roteiro
            </button>
          </div>
        ) : (
          <div>
            {items.map((script) => (
              <div
                key={script.id}
                className={`script-row ${script.is_urgent ? 'urgent-row' : ''}`}
              >
                <input
                  type="checkbox"
                  className="row-checkbox"
                  checked={selectedIds.includes(script.id)}
                  onChange={() => onToggleSelect(script.id)}
                  aria-label={`Selecionar ${script.title}`}
                />

                <div
                  className={`thumb-box ${script.is_urgent && !script.first_image_url ? 'urgent-thumb' : ''}`}
                  onClick={() => onOpenDetail(script.id)}
                  title="Abrir roteiro"
                >
                  {script.first_image_url ? (
                    <img src={script.first_image_url} alt={script.title} />
                  ) : script.is_urgent ? (
                    <Flame size={20} />
                  ) : (
                    <FileText size={20} />
                  )}
                </div>

                <div className="script-info" onClick={() => onOpenDetail(script.id)}>
                  <div className="script-title-line">
                    <h3 className="script-title">{script.title}</h3>
                    {script.is_urgent && <UrgentBadge />}
                    <StatusBadge status={script.status} />
                  </div>
                  <div className="script-meta">
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: 460,
                      }}
                    >
                      {script.body_preview}
                    </span>
                    {script.images_count > 0 && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <ImageIcon size={12} />
                        {script.images_count}
                      </span>
                    )}
                    {script.has_edits && (
                      <span style={{ color: '#6d28d9', fontWeight: 600 }}>• Com edição</span>
                    )}
                  </div>
                </div>

                <div className="script-date-col">
                  <span className="script-date-label">Publicação</span>
                  <span>{formatDateBR(script.publish_date)}</span>
                </div>

                <div className="script-actions">
                  {script.status === 'approved' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onPublishScript(script)}
                    >
                      <Rocket size={13} />
                      Publicar
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => onOpenDetail(script.id)}
                  >
                    <SlidersHorizontal size={14} />
                    {role === 'expert' ? 'Revisar' : script.status === 'expert_edited' ? 'Ver edição' : 'Editar'}
                  </button>
                  <button
                    type="button"
                    className="btn-icon-danger"
                    title="Excluir roteiro"
                    aria-label={`Excluir ${script.title}`}
                    onClick={() => onRequestDeleteOne(script)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="list-footer">
          <span>
            Mostrando <strong>{startIndex}</strong> a <strong>{endIndex}</strong> de{' '}
            <strong>{total}</strong> roteiros (máx. {limit} por página)
          </span>

          <div className="pagination-controls">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              <ChevronLeft size={14} />
              Anterior
            </button>
            <span style={{ padding: '0 6px', fontWeight: 600, color: '#334155' }}>
              {page} / {totalPages}
            </span>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
            >
              Próxima
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

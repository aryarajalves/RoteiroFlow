import React from 'react'
import { Flame } from 'lucide-react'

const STATUS_MAP = {
  pending_approval: { label: 'Aguardando aprovação', className: 'badge-pending' },
  expert_edited: { label: 'Edição do expert', className: 'badge-edited' },
  changes_requested: { label: 'Ajuste solicitado', className: 'badge-changes' },
  approved: { label: 'Aprovado', className: 'badge-approved' },
  published: { label: 'Publicado', className: 'badge-published' },
  rejected: { label: 'Reprovado', className: 'badge-rejected' },
}

export const STATUS_OPTIONS = [
  { value: 'pending_approval', label: 'Aguardando aprovação' },
  { value: 'expert_edited', label: 'Edição do expert' },
  { value: 'changes_requested', label: 'Ajuste solicitado' },
  { value: 'approved', label: 'Aprovado' },
  { value: 'published', label: 'Publicado' },
  { value: 'rejected', label: 'Reprovado' },
]

export function getStatusLabel(status) {
  return STATUS_MAP[status]?.label || status
}

export function StatusBadge({ status }) {
  const meta = STATUS_MAP[status] || { label: status, className: 'badge-pending' }
  return <span className={`badge ${meta.className}`}>{meta.label}</span>
}

export function UrgentBadge() {
  return (
    <span className="badge badge-urgent">
      <Flame size={11} />
      URGENTE
    </span>
  )
}

export function formatDateBR(dateStr) {
  if (!dateStr) return 'Sem data'
  const parts = String(dateStr).slice(0, 10).split('-')
  if (parts.length !== 3) return dateStr
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

export function formatDateTimeBR(isoStr) {
  if (!isoStr) return ''
  const [datePart, timePart] = String(isoStr).split('T')
  const formattedDate = formatDateBR(datePart)
  if (!timePart) return formattedDate
  return `${formattedDate} às ${timePart.slice(0, 5)}`
}

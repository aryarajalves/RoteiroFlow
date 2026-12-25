import React from 'react'

export function DiffViewer({ segments = [], summary = {} }) {
  if (!summary?.has_changes) {
    return (
      <div className="script-text-box" style={{ color: '#64748b' }}>
        Nenhuma alteração de texto em relação à versão original criada pelo Criador.
      </div>
    )
  }

  return (
    <div>
      <div className="diff-legend">
        <span>
          <span className="diff-removed">Texto removido</span> ({summary.removed_words || 0} palavra(s))
        </span>
        <span>
          <span className="diff-added">Texto adicionado</span> ({summary.added_words || 0} palavra(s))
        </span>
      </div>
      <div className="script-text-box" data-testid="diff-viewer">
        {segments.map((seg, idx) => {
          if (seg.kind === 'added') {
            return (
              <span key={idx} className="diff-added">
                {seg.text}
              </span>
            )
          }
          if (seg.kind === 'removed') {
            return (
              <span key={idx} className="diff-removed">
                {seg.text}
              </span>
            )
          }
          return <React.Fragment key={idx}>{seg.text}</React.Fragment>
        })}
      </div>
    </div>
  )
}

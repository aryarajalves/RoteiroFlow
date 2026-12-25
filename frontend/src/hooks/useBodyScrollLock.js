import { useEffect } from 'react'

let openModalCount = 0
let savedOverflow = ''
let savedPaddingRight = ''

/**
 * Trava o scroll da página de fundo enquanto houver qualquer modal aberto.
 * Suporta múltiplos modais empilhados (ex.: confirmação sobre detalhe).
 */
export function useBodyScrollLock(isLocked) {
  useEffect(() => {
    if (!isLocked) return undefined

    if (openModalCount === 0) {
      savedOverflow = document.body.style.overflow
      savedPaddingRight = document.body.style.paddingRight

      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
      document.body.style.overflow = 'hidden'
      if (scrollbarWidth > 0) {
        document.body.style.paddingRight = `${scrollbarWidth}px`
      }
    }
    openModalCount += 1

    return () => {
      openModalCount = Math.max(0, openModalCount - 1)
      if (openModalCount === 0) {
        document.body.style.overflow = savedOverflow
        document.body.style.paddingRight = savedPaddingRight
      }
    }
  }, [isLocked])
}

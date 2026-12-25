import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Search } from 'lucide-react'

const DDI_COUNTRIES = [
  { code: '+55', flag: '🇧🇷', name: 'Brasil' },
  { code: '+351', flag: '🇵🇹', name: 'Portugal' },
  { code: '+1', flag: '🇺🇸', name: 'EUA / Canadá' },
  { code: '+54', flag: '🇦🇷', name: 'Argentina' },
  { code: '+34', flag: '🇪🇸', name: 'Espanha' },
  { code: '+44', flag: '🇬🇧', name: 'Reino Unido' },
  { code: '+49', flag: '🇩🇪', name: 'Alemanha' },
  { code: '+33', flag: '🇫🇷', name: 'França' },
  { code: '+39', flag: '🇮🇹', name: 'Itália' },
  { code: '+52', flag: '🇲🇽', name: 'México' },
  { code: '+56', flag: '🇨🇱', name: 'Chile' },
  { code: '+57', flag: '🇨🇴', name: 'Colômbia' },
  { code: '+598', flag: '🇺🇾', name: 'Uruguai' },
  { code: '+595', flag: '🇵🇾', name: 'Paraguai' },
  { code: '+51', flag: '🇵🇪', name: 'Peru' },
  { code: '+244', flag: '🇦🇴', name: 'Angola' },
  { code: '+258', flag: '🇲🇿', name: 'Moçambique' },
  { code: '+81', flag: '🇯🇵', name: 'Japão' },
  { code: '+61', flag: '🇦🇺', name: 'Austrália' },
]

export function DdiSelect({ value = '+55', onChange }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [coords, setCoords] = useState(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)

  const computeCoords = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return null
    const dropdownHeight = 236
    const spaceBelow = window.innerHeight - rect.bottom
    const openUp = spaceBelow < dropdownHeight && rect.top > dropdownHeight
    return {
      top: openUp ? rect.top - dropdownHeight - 6 : rect.bottom + 6,
      left: rect.left,
      width: Math.max(230, rect.width),
    }
  }, [])

  const selected = useMemo(
    () => DDI_COUNTRIES.find((c) => c.code === value) || DDI_COUNTRIES[0],
    [value],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return DDI_COUNTRIES
    return DDI_COUNTRIES.filter(
      (c) => c.name.toLowerCase().includes(q) || c.code.includes(q),
    )
  }, [search])

  useLayoutEffect(() => {
    if (!open) return undefined
    const updatePosition = () => {
      const next = computeCoords()
      if (next) setCoords(next)
    }
    updatePosition()

    const handleClickOutside = (event) => {
      if (
        !triggerRef.current?.contains(event.target) &&
        !menuRef.current?.contains(event.target)
      ) {
        setOpen(false)
      }
    }
    const handleEsc = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('keydown', handleEsc, true)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('keydown', handleEsc, true)
    }
  }, [open, computeCoords])

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="input"
        aria-label="Selecionar DDI"
        aria-expanded={open}
        onClick={() => {
          setSearch('')
          if (!open) {
            setCoords(computeCoords())
            setOpen(true)
          } else {
            setOpen(false)
          }
        }}
        style={{
          width: 108,
          flexShrink: 0,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 4,
          cursor: 'pointer',
          padding: '8px 10px',
          fontWeight: 600,
        }}
      >
        <span>
          {selected.flag} {selected.code}
        </span>
        <ChevronDown size={14} style={{ color: '#64748b' }} />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label="Lista de DDIs"
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: coords.width,
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 10,
              boxShadow: '0 14px 35px rgba(15, 23, 42, 0.16)',
              zIndex: 1300,
              overflow: 'hidden',
            }}
          >
            <div style={{ padding: 8, borderBottom: '1px solid #f1f5f9', position: 'relative' }}>
              <Search
                size={13}
                style={{
                  position: 'absolute',
                  left: 16,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#94a3b8',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="text"
                className="input"
                autoComplete="off"
                placeholder="Buscar país ou DDI..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ padding: '6px 8px 6px 28px', fontSize: 12.5 }}
                autoFocus
              />
            </div>

            <div style={{ maxHeight: 185, overflowY: 'auto' }}>
              {filtered.length === 0 ? (
                <div style={{ padding: '12px 14px', fontSize: 12.5, color: '#64748b', textAlign: 'center' }}>
                  Nenhum país encontrado
                </div>
              ) : (
                filtered.map((country) => {
                  const isActive = country.code === selected.code
                  return (
                    <button
                      key={country.code}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onClick={() => {
                        onChange(country.code)
                        setOpen(false)
                      }}
                      style={{
                        width: '100%',
                        border: 'none',
                        background: isActive ? '#e0f2fe' : '#ffffff',
                        color: isActive ? '#0284c7' : '#0f172a',
                        padding: '8px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: 13,
                        fontWeight: isActive ? 600 : 500,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <span>
                        {country.flag} {country.name}
                      </span>
                      <span style={{ color: isActive ? '#0284c7' : '#64748b', fontWeight: 600 }}>
                        {country.code}
                      </span>
                    </button>
                  )
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

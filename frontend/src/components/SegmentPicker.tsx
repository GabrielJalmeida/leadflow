import { useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ChevronDownRegular } from '@fluentui/react-icons'
import type { SegmentCatalog } from '../lib/types'

function normalize(text: string) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

export function SegmentPicker({ value, catalog, onChange }: {
  value: string
  catalog?: SegmentCatalog
  onChange: (value: string) => void
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [filtering, setFiltering] = useState(false)
  const [active, setActive] = useState(-1)
  const query = filtering ? normalize(value) : ''
  const options = (catalog?.groups ?? []).flatMap(group => group.items.map(item => ({ ...item, group: group.category })))
    .filter(item => [item.label, ...item.aliases, item.group].some(text => normalize(text).includes(query)))

  function close() {
    setActive(-1)
    setOpen(false)
  }

  function select(label: string) {
    onChange(label)
    close()
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      close()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = event.key === 'ArrowDown'
        ? Math.min(active + 1, options.length - 1)
        : active > 0 ? active - 1 : options.length - 1
      setOpen(true)
      setActive(next)
      if (next >= 0) document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' })
    } else if (event.key === 'Enter' && open && options[active]) {
      event.preventDefault()
      select(options[active].label)
    }
  }

  return (
    <div className="field field--wide segment-picker" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) close()
    }}>
      <label htmlFor={`${id}-input`}>Segmento</label>
      <div className="segment-picker__control">
        <input ref={input} id={`${id}-input`} required maxLength={120} value={value}
          placeholder="Ex.: marcenaria, clínica…" autoComplete="off" role="combobox"
          aria-expanded={open} aria-controls={`${id}-options`} aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `${id}-${active}` : undefined}
          onFocus={() => { setFiltering(false); setOpen(true) }}
          onClick={() => setOpen(true)}
          onChange={event => { onChange(event.target.value); setFiltering(true); setOpen(true); setActive(-1) }}
          onKeyDown={onKeyDown} />
        <button className="icon-button" type="button" aria-label={open ? 'Fechar segmentos' : 'Mostrar segmentos'}
          onMouseDown={event => event.preventDefault()}
          onClick={() => {
            if (open) close()
            else { input.current?.focus(); setFiltering(false); setOpen(true) }
          }}><ChevronDownRegular aria-hidden="true" /></button>
      </div>
      <div className="segment-picker__menu" hidden={!open}>
        <ul id={`${id}-options`} role="listbox" aria-label="Sugestões de segmento">
          {options.map((item, index) => (
            <li id={`${id}-${index}`} key={item.slug} role="option" aria-selected={active === index}
              onMouseDown={event => event.preventDefault()} onClick={() => select(item.label)}>
              <span>{item.label}</span><small>{item.group}</small>
            </li>
          ))}
        </ul>
        {!options.length && <p role="status">{catalog ? 'Nenhuma sugestão. Você pode pesquisar pelo texto digitado.' : 'Digite o segmento para pesquisar.'}</p>}
      </div>
    </div>
  )
}

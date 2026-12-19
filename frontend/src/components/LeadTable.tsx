import { useEffect, useRef, useState } from 'react'
import { ArrowSortDownRegular, ArrowSortUpRegular, OpenRegular } from '@fluentui/react-icons'
import { createColumnHelper, createSortedRowModel, rowSortingFeature, sortFns, tableFeatures, useTable, type SortingState } from '@tanstack/react-table'
import type { LeadCard } from '../lib/types'
import { opportunityLabel } from '../lib/ptBR'

function CompanyAvatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const initials = words.slice(0, 2).map(word => Array.from(word)[0] ?? '').join('').toLocaleUpperCase('pt-BR') || '?'
  const tone = Array.from(name).reduce((sum, char) => (sum * 31 + (char.codePointAt(0) ?? 0)) >>> 0, 0) % 5
  return <span className={`lf-company-avatar lf-company-avatar--${tone}`} aria-hidden="true">{initials}</span>
}

const features = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel(), sortFns })
const column = createColumnHelper<typeof features, LeadCard>()
const columns = column.columns([
  column.accessor((lead) => lead.opportunity?.score ?? 0, {
    id: 'fit', header: 'Potencial',
    cell: (info) => {
      const value = info.getValue()
      const safe = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0
      return <div className="lf-fit-cell"><span className="fit-value">{Number.isFinite(value) ? value : '—'}</span><span className="lf-fit-track" aria-hidden="true"><span style={{ width: `${safe}%` }} /></span></div>
    },
  }),
  column.accessor('name', {
    header: 'Empresa',
    cell: (info) => <div className="company-cell lf-company-cell"><CompanyAvatar name={info.getValue()} /><div className="lf-company-copy"><strong title={info.getValue()}>{info.getValue()}</strong><span>{[info.row.original.location?.city, info.row.original.location?.state].filter(Boolean).join(' · ')}</span></div></div>,
  }),
  column.accessor((lead) => lead.opportunity?.type ?? 'review_needed', {
    id: 'opportunity', header: 'Oportunidade',
    cell: (info) => <span className="lf-opportunity-tag">{opportunityLabel(info.getValue())}</span>,
  }),
  column.accessor((lead) => lead.identity?.status==='matched'?'Confirmada':lead.identity?.status==='probable_match'?'Provável':'Incerta', {
    id: 'readiness', header: 'Identidade',
    cell: (info) => <span className={`state-label state-label--${info.getValue() === 'Confirmada' ? 'ready' : 'verify'}`}>{info.getValue()}</span>,
  }),
  column.accessor((lead) => lead.contact?.phone ?? '', {
    id: 'phone', header: 'Telefone',
    cell: (info) => info.getValue() || <span className="muted">—</span>,
  }),
  column.accessor((lead) => lead.website?.status ?? 'unknown', {
    id: 'website', header: 'Site',
    cell: (info) => {
      const lead = info.row.original
      return lead.website?.url ? <span className="website-cell" title={lead.website.url}>{lead.website.url.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span> : <span className="muted">{info.getValue() === 'not_found' ? 'Não encontrado' : '—'}</span>
    },
  }),
  column.display({ id: 'open', header: '', enableSorting: false, cell: () => <OpenRegular aria-hidden="true" className="row-open-icon" /> }),
])

type Props = {
  leads: LeadCard[]; selected: LeadCard | null; selectedKeys: Set<string>
  onSelectionChange: (lead: LeadCard, checked: boolean) => void
  onToggleAll: (checked: boolean) => void; onSelect: (lead: LeadCard) => void
}

export function LeadTable({ leads, selected, selectedKeys, onSelectionChange, onToggleAll, onSelect }: Props) {
  const [sorting, setSorting] = useState<SortingState>([{ id: 'fit', desc: true }])
  const selectAllRef = useRef<HTMLInputElement>(null)
  const table = useTable({ key: 'lead-opportunity-table', features, data: leads, columns, state: { sorting }, onSortingChange: setSorting })
  const selectable = leads.filter(lead => Boolean(lead.lead_key))
  const selectedCount = selectable.filter(lead => selectedKeys.has(lead.lead_key!)).length
  const allSelected = selectable.length > 0 && selectedCount === selectable.length
  const someSelected = selectedCount > 0 && !allSelected
  useEffect(() => { if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected }, [someSelected])

  return <div className="lead-table-wrap" role="region" aria-label="Tabela de oportunidades" tabIndex={0}>
    <table className="lead-table">
      <thead>{table.getHeaderGroups().map(group => <tr key={group.id}>
        <th className="selection-column" scope="col"><input ref={selectAllRef} type="checkbox" aria-label="Selecionar todos" checked={allSelected} disabled={!selectable.length} onChange={event => onToggleAll(event.target.checked)} /></th>
        {group.headers.map(header => {
          const sorted = header.column.getIsSorted()
          return <th key={header.id} scope="col" aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}>{header.isPlaceholder ? null : header.column.getCanSort() ? <button type="button" className="sort-button" onClick={header.column.getToggleSortingHandler()}><table.FlexRender header={header} />{sorted === 'asc' ? <ArrowSortUpRegular /> : sorted === 'desc' ? <ArrowSortDownRegular /> : null}</button> : <table.FlexRender header={header} />}</th>
        })}
      </tr>)}</thead>
      <tbody>{table.getRowModel().rows.map(row => {
        const lead = row.original
        const active = selected === lead || Boolean(selected?.lead_key && selected.lead_key === lead.lead_key)
        return <tr key={row.id} className={active ? 'is-selected' : ''} aria-selected={active} tabIndex={0} onClick={() => onSelect(lead)} onKeyDown={event => { if (event.target !== event.currentTarget) return; if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(lead) } }}>
          <td className="selection-column" onClick={event => event.stopPropagation()}><input type="checkbox" aria-label={`Selecionar ${lead.name}`} disabled={!lead.lead_key} checked={Boolean(lead.lead_key && selectedKeys.has(lead.lead_key))} onChange={event => onSelectionChange(lead, event.target.checked)} /></td>
          {row.getAllCells().map(cell => <td key={cell.id}><table.FlexRender cell={cell} /></td>)}
        </tr>
      })}</tbody>
    </table>
  </div>
}

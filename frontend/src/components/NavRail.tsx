import {
  CalendarClockRegular, ClipboardTaskList16Regular, CompassNorthwestRegular, DataTrendingRegular, HistoryRegular,
  PeopleTeamRegular, SettingsRegular, SparkleRegular,
} from '@fluentui/react-icons'
import type { ReactNode } from 'react'

export type View = 'autopilot' | 'metrics' | 'installation' | 'today' | 'review' | 'discover' | 'pipeline' | 'queue' | 'followups' | 'contacted' | 'ignored' | 'accepted' | 'hidden' | 'settings'
type Props = { view: View; onView: (view: View) => void }
type Item = { id: View; label: string; icon: ReactNode }

function LineIcon({ path }: { path: ReactNode }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{path}</svg>
}
const groups: { label: string; items: Item[] }[] = [
  { label: 'Workspace', items: [
    { id: 'today', label: 'Hoje', icon: <CalendarClockRegular /> },
    { id: 'discover', label: 'Descobrir', icon: <CompassNorthwestRegular /> },
    { id: 'autopilot', label: 'Autopilot', icon: <SparkleRegular /> },
    { id: 'metrics', label: 'Resultados', icon: <DataTrendingRegular /> },
    { id: 'review', label: 'Revisão de leads', icon: <ClipboardTaskList16Regular /> },
    { id: 'pipeline', label: 'Pipeline', icon: <DataTrendingRegular /> },
    { id: 'queue', label: 'Fila de contato', icon: <LineIcon path={<><rect x="4" y="5" width="16" height="14" rx="3"/><path d="M8 10h8M8 14h5"/></>} /> },
    { id: 'followups', label: 'Follow-ups', icon: <LineIcon path={<><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></>} /> },
  ] },
  { label: 'Biblioteca', items: [
    { id: 'accepted', label: 'Aceitos', icon: <PeopleTeamRegular /> },
    { id: 'contacted', label: 'Contactados', icon: <HistoryRegular /> },
    { id: 'ignored', label: 'Ignorados', icon: <LineIcon path={<><circle cx="12" cy="12" r="8"/><path d="m9 9 6 6m0-6-6 6"/></>} /> },
    { id: 'hidden', label: 'Escondidos', icon: <LineIcon path={<><path d="M3 3l18 18M10.6 10.7a2 2 0 0 0 2.7 2.7M6.2 6.6C4.2 8 3 10 2 12c2.3 4.2 5.6 6 10 6 1.6 0 3-.3 4.2-.9M10 6.2c.7-.1 1.3-.2 2-.2 4.4 0 7.7 2 10 6-.7 1.3-1.6 2.5-2.7 3.4"/></>} /> },
  ] },
]

export function NavRail({ view, onView }: Props) {
  function itemButton(item: Item) {
    return <button key={item.id} type="button" className={`nav-item ${view === item.id ? 'is-active' : ''}`} aria-current={view === item.id ? 'page' : undefined} aria-label={item.label} title={item.label} onClick={() => onView(item.id)}>{item.icon}<span>{item.label}</span></button>
  }
  return (
    <nav className="nav-rail" aria-label="Navegação principal">
      <div className="lf-brand">
        <div className="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" fill="none"><path d="M6 8v16h9M13 19l6-11h7l-6 11h6" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </div>
        <div className="lf-brand-copy"><strong>LeadFlow<span>.</span></strong><small>Sales intelligence</small></div>
      </div>
      {groups.map(group => <div key={group.label} className="nav-rail__group"><div className="lf-nav-label">{group.label}</div>{group.items.map(itemButton)}</div>)}
      <div className="nav-rail__spacer" />
      <div className="nav-rail__group lf-system-group"><div className="lf-nav-label">Sistema</div>{itemButton({id: 'settings', label: 'Configurações', icon: <SettingsRegular />})}{itemButton({id: 'installation', label: 'Instalação e backup', icon: <SettingsRegular />})}</div>
      <div className="lf-local-mark"><span className="lf-local-mark__icon" aria-hidden="true"><LineIcon path={<><rect x="4" y="5" width="16" height="11" rx="2"/><path d="M8 20h8m-4-4v4"/></>} /></span><div><strong>Workspace local</strong><small>LeadFlow Alpha</small></div></div>
    </nav>
  )
}

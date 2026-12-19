import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { ProductionJob, SiteReport, SiteSpec, SiteSpecSettings } from '../lib/types'

export function SiteWorkbench({ job, blocked }: { job: ProductionJob; blocked: boolean }) {
  const [expanded, setExpanded] = useState(false)
  const [preview, setPreview] = useState<{ version?: number }>()
  const spec = useQuery({
    queryKey: ['site-spec', job.id], queryFn: () => api.siteSpec(job.id), enabled: expanded,
  })
  const editable = !blocked && (job.state === 'waiting_human' || job.state === 'revision_requested')
  return <section className="contact-composer" aria-label="Fábrica de sites">
    <button type="button" className="button button--quiet" aria-expanded={expanded}
      onClick={() => setExpanded(current => !current)}>{expanded ? 'Recolher especificação' : 'Abrir especificação do site'}</button>
    {expanded && <>
      {spec.isPending && <p role="status">Carregando especificação…</p>}
      {spec.error && <p role="alert">{spec.error.message}</p>}
      {spec.data && <>
        <SiteSpecEditor key={spec.data.revision} spec={spec.data} editable={editable} onReload={spec.refetch} />
        <div className="composer-actions">
          <button type="button" className="button button--quiet" onClick={() => setPreview({})}>Prévia do rascunho salvo</button>
          {!blocked && <a className="button button--quiet" href={api.siteDraftUrl(job.id)}>Baixar rascunho estático</a>}
        </div>
      </>}
    </>}
    {job.artifacts.length > 0 && <div className="composer-actions">
      {job.artifacts.map(item => <button type="button" className="button button--quiet" key={item.version}
        onClick={() => setPreview({ version: item.version })}>Revisar site v{item.version}</button>)}
    </div>}
    {preview && <SitePreviewDialog id={job.id} version={preview.version} revision={spec.data?.revision}
      onClose={() => setPreview(undefined)} />}
  </section>
}

function SiteSpecEditor({ spec, editable, onReload }: { spec: SiteSpec; editable: boolean; onReload: () => unknown }) {
  const cache = useQueryClient()
  const [values, setValues] = useState(spec.settings)
  const save = useMutation({
    mutationFn: () => api.saveSiteSpec(spec.site_id, spec.revision, values),
    onSuccess: next => cache.setQueryData(['site-spec', spec.site_id], next),
  })
  const change = <K extends keyof SiteSpecSettings>(key: K, value: SiteSpecSettings[K]) =>
    setValues(current => ({ ...current, [key]: value }))
  return <form onSubmit={event => { event.preventDefault(); if (editable) save.mutate() }}>
    <p className="settings-help">Especificação {spec.revision ? `v${spec.revision}` : 'inicial'} · use apenas informações confirmadas.</p>
    <fieldset className="proposal-fields" disabled={!editable || save.isPending}>
      <label className="field"><span>Título do site</span>
        <input value={values.headline} maxLength={140} required onChange={e => change('headline', e.target.value)} />
      </label>
      <label className="field"><span>Apresentação</span>
        <textarea rows={3} value={values.intro} maxLength={450} onChange={e => change('intro', e.target.value)} />
      </label>
      <label className="field"><span>Seção principal</span>
        <select value={values.section} onChange={e => change('section', e.target.value as SiteSpecSettings['section'])}>
          <option value="about">Sobre a empresa</option><option value="services">Serviços</option><option value="portfolio">Portfólio</option>
        </select>
      </label>
      <label className="field"><span>Conteúdo da seção · um parágrafo por linha</span>
        <textarea rows={5} maxLength={1800} value={values.content||''} onChange={e=>change('content',e.target.value)}/>
      </label>
      <label className="field"><span>Cor de destaque</span>
        <input type="color" value={values.accent} onChange={e => change('accent', e.target.value)} />
      </label>
    </fieldset>
    {editable && <button className="button button--primary" disabled={save.isPending || !values.headline.trim()}>
      {save.isPending ? 'Salvando…' : 'Salvar especificação'}
    </button>}
    {!editable && <p className="settings-help">Especificação em leitura. Solicite ajustes no material para voltar a editar.</p>}
    {save.error && <p role="alert">{save.error.message} <button type="button" className="button button--quiet"
      onClick={() => { save.reset(); void onReload() }}>Atualizar especificação</button></p>}
  </form>
}

function SitePreviewDialog({ id, version, revision, onClose }: {
  id: string; version?: number; revision?: number; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [mobile, setMobile] = useState(false)
  const report = useQuery({
    queryKey: ['site-report', id, version ?? 'draft', version === undefined ? revision : null],
    queryFn: () => api.siteReport(id, version),
  })
  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])
  const heading = version ? `Prévia do site v${version}` : 'Prévia do rascunho local'
  return <dialog ref={dialog} className="site-preview-dialog" aria-label={heading} onClose={onClose}>
    <div className="site-preview-toolbar">
      <strong>{heading}</strong>
      <div className="composer-actions">
        <button type="button" className="button button--quiet" aria-pressed={!mobile} onClick={() => setMobile(false)}>Desktop</button>
        <button type="button" className="button button--quiet" aria-pressed={mobile} onClick={() => setMobile(true)}>Celular</button>
        <button type="button" className="button button--quiet" onClick={() => dialog.current?.close()}>Fechar prévia</button>
      </div>
    </div>
    {report.isPending && <p role="status">Conferindo o site…</p>}
    {report.error && <p role="alert">{report.error.message}</p>}
    {report.data && <>
      <p className="settings-help">Prévia estática. Links externos, scripts e formulários ficam desativados.</p>
      <div className="site-preview-canvas"><iframe className={mobile ? 'is-mobile' : undefined}
        title="Site em prévia isolada" src={api.sitePreviewUrl(id, version)}
        sandbox="" referrerPolicy="no-referrer" /></div>
      <ReportChecks report={report.data} />
    </>}
  </dialog>
}

function ReportChecks({ report }: { report: SiteReport }) {
  return <details open className="site-preview-checks">
    <summary>Verificações do HTML recebido</summary>
    <ul>
      <li>Título {report.title ? `presente · ${report.title}` : 'ausente'}</li>
      <li>Idioma {report.language_declared ? 'declarado' : 'ausente'}</li>
      <li>Viewport {report.viewport_declared ? 'declarado' : 'ausente'}</li>
      <li>{report.h1_count} título(s) H1 · referência: um título principal</li>
      <li>{report.images_without_alt} imagem(ns) sem atributo alt</li>
      {report.inactive_links > 0 && <li>{report.inactive_links} link(s) inativo(s) na prévia</li>}
      {report.missing_local_paths.length > 0 && <li>Arquivos locais não encontrados: {report.missing_local_paths.join(', ')}</li>}
      {report.limited_assets && <li>Alguns recursos ficaram acima do limite de prévia.</li>}
    </ul>
  </details>
}

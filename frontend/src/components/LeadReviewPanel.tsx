import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api } from '../lib/api'
import { reviewChecks } from '../lib/commercial'
import type { LeadCard, LeadReview } from '../lib/types'

export function LeadReviewPanel({ lead, onSave, onContinue }: { lead: LeadCard; onSave: (lead: LeadCard) => void; onContinue: () => void }) {
  const [note, setNote] = useState(lead.review?.note ?? '')
  const review = useMutation({
    mutationFn: (status: LeadReview['status']) => api.saveReview(lead.lead_key!, status, note),
    onSuccess: ({ lead: updated }) => onSave(updated),
  })
  const checks = reviewChecks(lead)

  return <section id="lead-review" className="inspector-section lead-review" tabIndex={-1} aria-label="Revisão manual">
    <div className="section-title"><span>Revisão manual</span></div>
    <p className="settings-help">{lead.review?.status === 'reviewed' ? 'Revisão concluída' : lead.review?.status === 'needs_more' ? 'Mais evidências necessárias' : 'Ainda sem revisão manual'}
      {lead.review?.reviewed_at && <> · {new Date(lead.review.reviewed_at).toLocaleDateString('pt-BR')}</>}
    </p>
    {checks.length > 0 && <ul className="review-checks">{checks.map(check => <li key={check}>{check}</li>)}</ul>}
    <a className="lead-sources-jump" href="#lead-sources">Abrir fontes e verificações</a>
    {lead.lead_key && <>
      <label className="field"><span>Anotações da revisão</span>
        <textarea rows={3} maxLength={3000} value={note} onChange={event => setNote(event.target.value)} disabled={review.isPending} />
      </label>
      <div className="composer-actions">
        <button type="button" className="button button--primary" disabled={review.isPending} onClick={() => review.mutate('reviewed')}>Marcar revisado</button>
        <button type="button" className="button button--quiet" disabled={review.isPending} onClick={() => review.mutate('needs_more')}>Precisa de evidências</button>
      </div>
      {lead.review?.status === 'reviewed' && ['new', 'accepted', 'queued'].includes(lead.lifecycle?.status ?? 'new') &&
        <button type="button" className="button button--primary" onClick={onContinue}>Continuar para o primeiro contato</button>}
      {review.isSuccess && <p className="settings-help" role="status">Revisão registrada.</p>}
      {review.isError && <p className="settings-help" role="alert">{review.error.message}</p>}
    </>}
  </section>
}

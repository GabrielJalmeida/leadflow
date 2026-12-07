import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { CommercialOperation, LeadCard, LeadProduction } from '../lib/types'

export type GuidedTarget = 'review' | 'operations' | 'brief' | 'production-real' | 'proposal' | 'accept' | 'payment' | 'delivery'

type Step = { title: string; hint: string; button: string; target: GuidedTarget }

function nextAction(lead: LeadCard, operation: CommercialOperation, production?: LeadProduction): Step {
  const order = operation.order
  if (!order) {
    if (lead.review?.status !== 'reviewed') return {
      title: 'Confira a empresa', hint: 'Verifique se o cadastro corresponde à empresa e procure o site oficial.',
      button: 'Revisar este lead', target: 'review',
    }
    if (!operation.can_approve) return {
      title: 'Lead já atendido ou arquivado', hint: 'Confira a revisão e o histórico comercial deste lead.',
      button: 'Ver revisão', target: 'review',
    }
    return {
      title: 'Escolha como falar com a empresa', hint: 'Escolha o canal para preparar a mensagem.',
      button: 'Preparar primeiro contato', target: 'operations',
    }
  }
  if (operation.deployments.length) return {
    title: 'Entrega registrada', hint: 'Veja o site entregue e o histórico de publicações ou abra uma manutenção.',
    button: 'Ver entrega', target: 'delivery',
  }
  if (!order.accepted_proposal) {
    if (order.contact_state === 'declined' || order.contact_state === 'opted_out') return {
      title: 'Contato encerrado', hint: 'Consulte as mensagens que ficaram registradas.',
      button: 'Ver conversa', target: 'operations',
    }
    if (order.contact_state === 'approved') return {
      title: 'Envie a primeira mensagem', hint: 'Acompanhe a conversa no canal escolhido e registre a resposta quando chegar.',
      button: 'Acompanhar conversa', target: 'operations',
    }
    if (order.contact_state === 'contacted') return {
      title: 'Acompanhe a resposta', hint: 'Quando a empresa responder, cole a mensagem para receber uma sugestão de resposta.',
      button: 'Abrir conversa', target: 'operations',
    }
    if (!production?.items.some(job => job.state === 'approved')) return {
      title: 'Escolha o material para mostrar ao cliente', hint: 'Prepare um conceito em PNG ou um protótipo em ZIP com os dados da empresa.',
      button: 'Escolher conceito ou protótipo', target: 'production-real',
    }
    if (!operation.proposal) return {
      title: 'Monte a proposta', hint: 'Salve a oferta com escopo, preço e prazo. Você envia a proposta pelo canal do cliente.',
      button: 'Preencher proposta', target: 'proposal',
    }
    return {
      title: 'Acompanhe o aceite', hint: 'Quando o cliente aceitar a proposta, registre o valor combinado e a referência do aceite.',
      button: 'Ver aceite da proposta', target: 'accept',
    }
  }
  if (order.payment_state === 'awaiting_payment') return {
    title: 'Acompanhe o Pix', hint: 'Envie sua chave ao cliente e confirme o crédito no extrato. Se quiser adiantar o site, abra Produção.',
    button: 'Ver pedido e pagamento', target: 'payment',
  }
  if (operation.site?.state !== 'approved') return {
    title: 'Revise o site para entrega', hint: 'Importe, revise e aprove o ZIP do site em Produção.',
    button: 'Abrir produção real', target: 'production-real',
  }
  return {
    title: 'Publique e registre a entrega', hint: 'Suba o site na hospedagem, confira a URL e registre a publicação.',
    button: 'Registrar entrega', target: 'delivery',
  }
}

export function LeadNextAction({ lead, onNavigate }: { lead: LeadCard; onNavigate: (target: GuidedTarget) => void }) {
  const leadKey = lead.lead_key!
  const operation = useQuery({
    queryKey: ['operation', leadKey], queryFn: () => api.operationForLead(leadKey),
  })
  const order = operation.data?.order
  const needsProduction = (order?.contact_state === 'interested' && !order.accepted_proposal) || order?.payment_state === 'paid'
  const production = useQuery({
    queryKey: ['lead-production', leadKey, 'real'], queryFn: () => api.productionForLead(leadKey, 'real'),
    enabled: Boolean(needsProduction) && !operation.data?.deployments.length,
  })
  const awaitingProduction = needsProduction && !operation.data?.deployments.length && !production.data

  return <section className="lead-next-action" aria-label="Próxima ação">
    <h3>Próxima ação</h3>
    {operation.isError || (awaitingProduction && production.isError)
      ? <><p role="alert">Não foi possível carregar a próxima ação.</p>
        <button type="button" className="button button--quiet" onClick={() => void (operation.isError ? operation : production).refetch()}>Tentar novamente</button></>
      : !operation.data || awaitingProduction
        ? <p role="status">Carregando…</p>
        : <NextStep step={nextAction(lead, operation.data, production.data)} onNavigate={onNavigate} />}
  </section>
}

function NextStep({ step, onNavigate }: { step: Step; onNavigate: (target: GuidedTarget) => void }) {
  return <>
    <strong>{step.title}</strong>
    <p>{step.hint}</p>
    <button type="button" className="button button--primary" onClick={() => onNavigate(step.target)}>{step.button}</button>
  </>
}

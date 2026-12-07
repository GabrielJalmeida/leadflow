import type { LeadCard } from '../lib/types'

export function LeadContactChannels({ lead }: { lead: LeadCard }) {
  const channels = lead.contact_channels
  const whatsapp = channels?.whatsapp_number
  const instagram = channels?.instagram_url
  return <div className="lead-contact-channels">
    {whatsapp ? <small>{channels.whatsapp_source === 'explicit' ? 'WhatsApp informado' : 'WhatsApp possível'} · +{whatsapp}</small>
      : <small>{lead.contact.phone ? `Telefone ${lead.contact.phone} · Sem número para WhatsApp` : 'Sem número para WhatsApp'}</small>}
    {instagram ? <a href={instagram} target="_blank" rel="noreferrer">Instagram · @{new URL(instagram).pathname.split('/')[1]}</a>
      : <small>Instagram não encontrado</small>}
  </div>
}

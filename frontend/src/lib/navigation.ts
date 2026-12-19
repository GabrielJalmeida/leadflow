import {useEffect,useState} from 'react'
export const sections=[
  ['office','Hoje','hoje',{office:'Escritório',today:'Pendências',followups:'Retornos'}],
  ['agency','Piloto automático','piloto',{agency:'Buscas e agenda',discover:'Pesquisa avançada',autopilot:'Análise comercial'}],
  ['leads','Leads','leads',{leads:'Todos',queue:'Fila',accepted:'Aceitos',contacted:'Contatados',ignored:'Ignorados',hidden:'Ocultos',review:'Evidências'}],
  ['pipeline','Pipeline','pipeline',{pipeline:'Quadro',metrics:'Resultados'}],
  ['whatsapp','Conversas','conversas',{whatsapp:'WhatsApp'}],
  ['projects','Clientes','clientes',{projects:'Projetos'}],
  ['settings','Configurações','configuracoes',{settings:'Mensagens e IA',installation:'Provedores e backup'}],
] as const
type Keys<T> = T extends unknown ? keyof T : never
export type View=Keys<(typeof sections)[number][3]>
export const sectionOf=(view:View)=>sections.find(s=>Object.hasOwn(s[3],view))!
export const viewLabels=Object.assign({},...sections.map(s=>s[3])) as Record<View,string>
function read():View{
  const [name,search]=location.hash.slice(2).split('?')
  const section=sections.find(s=>s[2]===name)??sections[0]
  const tab=new URLSearchParams(search).get('aba')
  return tab&&Object.hasOwn(section[3],tab)?tab as View:section[0]
}
export function useNavigation(){
  const [view,change]=useState(read)
  useEffect(()=>{
    const sync=()=>{if(location.hash.startsWith('#/')||!location.hash)change(read())}
    window.addEventListener('hashchange',sync)
    return ()=>window.removeEventListener('hashchange',sync)
  },[])
  return [view,(next:View)=>{
    const [main,,slug]=sectionOf(next)
    location.hash='/'+slug+(main===next?'':'?aba='+next)
    change(next)
  }] as const
}

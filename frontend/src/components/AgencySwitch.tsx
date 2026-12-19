import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query'
import {request} from '../lib/api'
type Status={paused:boolean}
const path='/autopilot/control'
const queryKey=['agency-switch']
export function AgencySwitch(){
  const cache=useQueryClient()
  const state=useQuery({queryKey,queryFn:()=>request<Status>(path),refetchInterval:15000})
  const action=useMutation({
    mutationFn:(paused:boolean)=>request<Status>(path,{method:'PUT',body:JSON.stringify({paused})}),
    onSuccess:data=>{cache.setQueryData(queryKey,data);void cache.invalidateQueries({queryKey:['agency']})},
    onError:e=>window.alert(e.message)
  })
  if(!state.data)return state.isError?<button className="button" onClick={()=>state.refetch()}>Rever pausa</button>:null
  const paused=state.data.paused
  return <button className="button agency-pause" aria-pressed={paused} disabled={action.isPending} onClick={()=>{
    if(window.confirm(paused?'Retomar as automações habilitadas? Conversas pausadas continuam em espera.':'Pausar pesquisas agendadas, prévias, rascunhos e respostas? Envios na fila serão cancelados. Operações já em andamento podem terminar.'))action.mutate(!paused)
  }}>{paused?'Retomar agentes':'Pausar agentes'}</button>
}

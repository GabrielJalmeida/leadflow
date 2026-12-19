import type {LifecycleStatus} from './types'
export const stages=[
 ['accepted','Aceito',['accepted','queued']],
 ['responded','Em conversa',['contacted','awaiting_response','responded','negotiating']],
 ['proposal_sent','Proposta',['proposal_sent']],
 ['won','Ganho',['won']],
 ['lost','Perdido',['lost']]
] as const
export function stageOf(key:LifecycleStatus){
 return stages.find(s=>s[2].some(v=>v===key))?.[1]??(key==='new'?'Triagem automática':'Arquivado')
}
export const count=(n:number,one:string,many:string)=>n+' '+(n===1?one:many)

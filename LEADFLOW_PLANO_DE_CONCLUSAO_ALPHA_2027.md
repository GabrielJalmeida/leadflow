# LeadFlow — Plano de conclusão da Alpha e validação comercial
**Revisão 1.1 | 20/12/2026 | Documento de decisão, engenharia e execução**

> Objetivo: transformar o LeadFlow existente em um fluxo de vendas operante e confiável para janeiro de 2027, sem ampliar o produto. Este plano deve reger as próximas intervenções de estabilização. Não substitui a documentação de arquitetura, o histórico ou os planos futuros; decide o que entra e o que não entra neste ciclo de conclusão.

## 1. Situação e princípio de trabalho
O produto já passou por pesquisa, inteligência de oportunidade, CRM, automação de missões, conexão oficial e local do WhatsApp, atendimento contextual, transcrição de áudio, geração de prévias, Netlify, revisão visual independente, escritório 3D/2D, gestão de projetos e recuperação de contato. Isso é suficiente em variedade de recursos para o escopo comercial inicial. O problema a solucionar agora é previsibilidade: provar que as etapas conectadas funcionam, que uma falha não destrói a fila ou obriga a reconfigurar todo o produto, e que o proprietário precisa assumir apenas o fechamento no caminho normal.

### Base congelada
- GitHub: https://github.com/GabrielJalmeida/leadflow — branch main, commit `745f53a9ea10bca6733b4c512275c02c2b0ed612`, verificado em 20/12/2026.
- LeadFlow v14.12; pacote Python `0.2.0a9`; SQLite esquema 28. ZIP local anterior: `LeadFlow_v14_12_Recuperacao_WhatsApp.zip`.
- A referência de código para as próximas alterações é o commit público acima. O ZIP previamente entregue tem referências visuais de terceiros destinadas à pesquisa local; o GitHub público contém 20 pranchas autorais substitutas. Não misturar os dois silenciosamente; anotar a origem do aplicativo efetivamente testado.
- O proprietário informou em 20/12/2026 que testou os agentes e eles estão funcionando. Isso é evidência prática positiva, mas não identifica todas as etapas ou versões exatas exercitadas.
- CI do commit atual confirmado: [LeadFlow CI, execução 50541083237](https://github.com/GabrielJalmeida/leadflow/actions/runs/50541083237), job verify concluído com sucesso. Passaram instalação, testes Node do conector, pytest, build frontend, instalação Chromium e smoke UI. O CI é Ubuntu, não prova empacotamento/DPAPI/WhatsApp real em Windows.
- Relatório histórico da v14.12: 377 testes Python aprovados, um ignorado (DPAPI), cinco subtestes aprovados; Node 14 aprovados e um ignorado (Chromium naquela sessão); build e wheel concluídos. Não confundir com contagens novas de CI nem afirmar que a conexão externa foi testada aqui.
- Nesta revisão foi feita análise documental, inspeção direcionada de código e confirmação do CI remoto. Não foram enviados WhatsApps, criados deployments nem alterado o fonte, banco, credenciais ou repositório.

### Regra central — congelamento de funcionalidades
Nenhuma tarefa entra se não corrigir defeito reproduzível, impedir perda de venda dentro do fluxo aprovado, reduzir um bloqueio operacional comprovado ou atender um requisito de segurança indispensável. Não refazer tela, framework, banco, agente, prompt ou a arquitetura por preferência. Desempenho e estética só entram se violarem um critério de conclusão. Preservar o escritório grafite/âmbar e o Core manual. Não criar uma nova versão a cada observação, nem pedir para o proprietário reinstalar ou reconectar integrações a cada patch.

## 2. Reconciliação das decisões
Foram usados o plano v14 (incluindo os adendos v14.4–v14.12), o v13 e o v12 (que incorpora o v11 e o histórico consolidado v10), o inventário/reconciliação das sete especificações originais do LEADFLOW.zip, o README, CHANGELOG e relatórios de estabilização/qualidade/recuperação, além das decisões mais recentes da conversa. As especificações antigas são contexto, não novas ordens de implementação.

| Intenção original | Decisão de conclusão |
|---|---|
| Agência autônoma, dono define objetivo | Preservar; rotina normal termina em aceite e alerta humano. |
| LeadFlow Core secundário, escritório real | Preservar ambos; animação não é indicador suficiente de trabalho. |
| Uma experiência simples, tema grafite/âmbar | Já existe; sem redesign. Corrigir somente ação enganosa, invisível ou bloqueada. |
| Buscar 100 leads/dia e vender em escala | Visão posterior. No piloto, missões pequenas e medição da elegibilidade; não confundir pesquisa com envio. |
| Lead com WhatsApp e sem site | Identidade, rota verificável, ausência de site após investigação, sem duplicidade; manter a distinção entre desconhecido e não encontrado. Sem revisão humana obrigatória de cada lead. |
| Iniciar contato automaticamente | Inbound/pedido de proposta e autorizações válidas registradas habilitam automação sem nova aprovação repetitiva quando elegíveis. Contato público não é consentimento. Não transformar tecla Enter, link ou QR em contorno das regras. |
| Integração facilitada | Preservar sessão e credenciais funcionais; validar recuperação, não trocar canal à força. |
| Negociação natural, áudio | Texto e transcrição de áudio por padrão no canal local; responder por texto. Não exigir frases exatas, não mencionar Gabriel espontaneamente; sem promessa inventada. |
| Agentes produzirem design excelente | Preservar produção + veto independente + limites de tentativas. Validar em ramos reais, não criar mais agentes ou bibliotecas de skills. |
| Imagem e protótipo online | A entrega vigente da v14.11 substitui v14.10: ambos juntos, somente aprovados e verificados. Netlify com subdomínio, sem domínio pago. |
| Só assumir quando o cliente decidir contratar | Alerta persistente de aceite, contexto e pausa daquele atendimento; pagamento e formalização manuais. Recusa/opt-out e falhas de segurança são exceções legítimas. |
| Produção final, domínio, pagamento, pós-venda totalmente autônomos | Visão futura: fora deste ciclo. Core existente continua disponível para entrega/registro manual. |
| SaaS multiempresa, assinatura/comissão, marketplace/curso | Preservar em backlog, não é requisito de janeiro nem da Beta local. |
| Piloto formal E antes dispensado | Decisão revista: pequena validação de campo torna-se obrigatória; não iniciar nova frente de pesquisa de produto. |

### Oferta única para o piloto
Proposta-base vigente do fluxo comercial local: **R$ 99 pela criação de uma página profissional responsiva**, com apresentação do negócio e CTA de contato; prévia demonstrativa sem obrigação de contratar. A mensalidade R$ 49, hospedagem definitiva, domínio, SLA no mesmo dia, franquia de alterações e descontos apareceram em planos antigos, mas não são condições automaticamente aprovadas na v14.12 local. Confirmar o catálogo efetivo uma vez antes do piloto (o que inclui/exclui e termos de entrega). Nenhum agente deve presumir valor, promessa ou condição que não esteja confirmada. Não tentar unificar o catálogo legado e o local neste ciclo, salvo se um erro observado fizer o cliente receber oferta contraditória.

## 3. Definição de produto — fluxo único
Entrada inicial: instalador existente, dados disponíveis, conexão válida de provedor, conta e canal selecionados. O proprietário define segmento, cidade/UF, meta de qualificados, oferta, horário e orçamento. Depois libera os agentes.

```mermaid
flowchart TD
 A[Missão ou pedido autorizado] --> B[Pesquisa e qualificação]
 B --> C{Elegibilidade comprovada?}
 C -- Não --> D[Registrar motivo; seguir com outros]
 C -- Sim --> E{Autorização de comunicação?}
 E -- Não --> F[Aguardar pedido ou autorização válida]
 E -- Sim --> G[Contato / conversa vinculada]
 F -->|Autorização comprovada| G
 G --> H[Comercial: contextualizar, negociar e obter briefing]
 H --> I{Solicitou prévia?}
 I -- Sim --> J[Produção do HTML responsivo]
 J --> K{Qualidade técnica e visual aprovou?}
 K -- Não --> L[Crítica e nova tentativa limitada]
 L --> J
 K -- Sim --> M[Deploy demonstrativo e verificação HTTPS]
 M --> N[Enviar imagem aprovada e link juntos]
 N --> H
 I -- Não --> O{Aceite inequívoco?}
 O -- Sim --> P[Alerta persistente + transferência humana]
 O -- Ainda não --> Q[Aguardar resposta / retorno elegível]
 Q --> H
 P --> R[Proprietário: fechamento, pagamento e entrega]
```

O desenho é lógico, não proposta de novo motor de estados. Recusas, pedidos humanos, revogação, orçamento esgotado e erros de transporte são transversais. O aceite inequívoco também pode ocorrer antes da prévia e deve ser reconhecido, sem exigir frase exata; ainda assim não presume pagamento ou publicação. Capacidade de retomar um chat após falha de consulta não autoriza reativar conversas deliberadamente assumidas, encerradas ou revogadas.

### Ação humana normal e exceções
- **Inicial:** configurar/validar conexões, definir oferta e missão. Autorizações podem vir de clientes iniciando o atendimento (anúncios de mensagens, link de proposta, indicação com permissão) ou de registros importados cuja procedência seja verificável. A v14.12 exige correspondência de número e elegibilidade para determinadas entradas por convite/importação; testar essa experiência antes de investir em campanha. Não presumir que todo lead inbound externo será aceito automaticamente.
- **Operação normal:** nenhum clique para qualificação, geração, aprovação visual, hospedagem de demonstração ou resposta elegível. O cadastro de autorizações pré-existentes evita confirmações repetidas, sem fabricar consentimento.
- **Fechamento:** aviso grande e persistente, motivo, empresa, histórico e ação para assumir. Responsável confirma escopo, solicita/recebe pagamento, registra e entrega o site final pelo fluxo existente. Aceite ≠ pagamento ≠ publicação. Não divulgar nome do proprietário sem pergunta.
- **Exceções:** pedido de humano, incerteza comercial material, áudio incompreensível, destino divergente, envio/publicação incertos e incidentes de segurança. Mostrar motivo e ação; não congelar outras conversas sem necessidade. Alertas operacionais não devem se passar por venda. Não prometer autonomia sem exceções.

## 4. Arquitetura existente: pontos de intervenção, não de reconstrução
| Função | Blocos a inspecionar quando houver defeito | Contrato |
|---|---|---|
| Direção | autopilot/director.py, calendar_service.py, mission_command.py | Ciclo único/agendado, orçamento, pausa, sem duplicar pesquisa concluída. |
| Pesquisa | search_service.py, providers/, services/investigator.py | Evidência e limite do provedor; resultado parcial explícito. |
| Análise | autopilot/prospecting.py, director.py | Identidade/WhatsApp/site + histórico; nota não substitui evidência. |
| Integração | autopilot/local_wa.py, local_queue.py, whatsapp-connector/index.cjs; whatsapp.py e wa_connection.py oficiais | Conta exata, sessão, registro idempotente, tempo de espera, estados verificáveis. |
| Comercial | autopilot/local_sales.py, sales_brief.py, agency_skills.py, local_voice.py; wa_agent.py para canal oficial | Conversação natural, oferta, recusa, áudio, aceite, acompanhamento. |
| Produção | autopilot/site_delivery.py, local_sales.py, preview_quality.py | Fatos do briefing, layout por nicho, artefato versionado. |
| Qualidade/hosting | autopilot/preview_quality.py, preview_hosting.py, managed_sites.py | Produção e parecer independente separados, veto independente, hash, HTTPS, imagem + link. |
| Coordenação e ação humana | autopilot/attention.py, office.py, frontend/src/components/{Office,AttentionAlert,ClosingAlert,LocalWhatsApp}.tsx | Estado persistente, contexto e próxima ação real. |
| Dados/instalação | storage.py, autopilot/schema.py, local_installation.py, desktop.py, Iniciar-LeadFlow.cmd | Mesmo banco/perfil, backup, migração aditiva quando indispensável. |

Caminho local QR é experimental: a automação do fluxo mais recente está nele, não se deve supor paridade funcional completa da Cloud API. Não operar simultaneamente dois canais na mesma conversa. Para piloto, validar o canal e a conta que já funcionam, sem mexer em credenciais desnecessariamente. O canal oficial autorizado é a direção de produção durável; a rota experimental não é uma garantia de operação comercial contínua e não deve ser ampliada para clientes do software sem governança. Se depender de ferramenta não autorizada ou vulnerabilidade grave explorável sem mitigação, limitar a laboratório, usar caminho autorizado existente ou registrar bloqueio; não contornar restrições. Nenhuma verificação de dependências atuais ocorreu nesta tarefa.

## 5. Etapas com portas de saída (gates)
**Não avançar etapa com P0/P1 em aberto.** Se o resultado já passa, registrar evidência e encerrar sem alteração no código. As datas abaixo são metas de trabalho, não promessa; uso dos tokens e tempo do operador são restrições reais.

| Etapa | Objetivo | Ações restritas | Gate / evidência | Janela proposta |
|---|---|---|---|---|
| C0 — Congelar base | Fixar versão e condições | Registrar commit/ZIP, conta/canal, DB ativo, oferta, limites; backup e arquivo de recuperação; anotar estado da conexão, modelo e ambiente. | Versão exata identificada, backup recuperável em cópia isolada, configuração registrada sem segredos. | 21–22/12 |
| C1 — Runtime e pesquisa | Provar abertura, restauração e qualificação | Exercitar Windows, operação com só servidor aberto, pausa, reinício, falha de provedor; comparar 3 missões de 10 qualificados em mercados do piloto; checar amostra. | Sem crash, preservação de dados e sessão, sem duplicatas, motivos de falta de leads claros; meta parcial aceitável. | 22–23/12 |
| C2 — Atendimento controlado | Demonstrar agente em situação real de teste | Segundo número próprio, mensagens naturais, áudio, rejeição, pedido humano, aceite, falha de consulta, pausa/retomada, sem cobranças. | Histórico de envio/entrada/resposta, alertas, estado correto; zero destinatários errados, duplicação ou reenvio incerto. | 23–27/12 |
| C3 — Protótipo e qualidade | Verificar ciclo assíncrono e entrega | Casos completos de 3 nichos, captura desktop/mobile, auditor, aprovação/veto, deploy controlado somente com autorização e quota, conferência do link no celular. | Nenhuma prévia sai antes de aprovação; imagem e URL correspondem; falha fica visível; pelo menos 3 demonstrações aceitas pela revisão técnica e humana de auditoria. | 27–30/12 |
| C4 — Piloto operacional | Exercer fluxo com demanda real autorizada | Um segmento por ciclo, volume inicial pequeno (até 5 contatos elegíveis por dia, não mínimo); acompanhar 5 dias úteis; registrar fatos, feedback, tempos e custos. | 5 dias úteis sem P0/P1 não mitigado, sem intervenção rotineira antes do aceite no happy path, oportunidades e bloqueios rastreados. | Primeira quinzena de janeiro |
| C5 — Release Beta local | Fechar pacote reproduzível | Build Windows com script atual, testes/CI verdes, smoke clean install e upgrade (cópia); release notes e relatório; congelar versão. | Matriz obrigatória aprovada, rollback verificado, sem incidentes bloqueadores, riscos residuais explícitos e aceitos. | Após C4 |

A sequência pode avançar mais rápido se a versão existente já atender. A meta é ter uma candidata à Beta pronta para operação acompanhada até 30/12, se C0–C3 passarem; a classificação Beta depende do piloto C4 e gate C5. Não fabricar casos comerciais para cumprir prazo. Uma contratação real não é controlável por testes; se ninguém aceitar, o handoff é validado com teste próprio e a falta de conversão é marcada como dado comercial, não como sucesso ou bug. A Beta fica condicionada a estabilidade e validação autorizada de fluxo, não a faturamento prometido. Janeiro é a meta estratégica definida pelo proprietário; sazonalidade não foi reavaliada neste trabalho.

## 6. Casos de teste de aceitação
Reutilizar testes existentes (em especial test_stabilization.py, test_mission_voice_lab.py, test_local_wa.py, test_qualification_yield.py, Node test.cjs e smoke_ui.py). Separar **S** = simulado; **W** = Windows próprio; **P** = piloto autorizado. Um sucesso em S não substitui W/P. Executar os casos negativos em testes/mocks quando possam causar efeito externo. Não simular incidentes contra contatos reais.

| ID | Cenário | Critério de aceite | Evidência | Gate |
|---|---|---|---|---|
| T01 | Atualização mesmo perfil e banco antigo | Configurações, chaves/DPAPI, sessão, leads e histórico mantidos; sem nova autenticação salvo revogação/expiração pelo serviço. Backup íntegro. | S/W: DB ativo, contagens e status redigidos. | C0/C1 |
| T02 | Iniciar/encerrar/reabrir; fechar só aba do painel | Processo opera quando servidor ativo; não depende de animação. Encerramento completo para o worker. Nenhum crash por perfil QR inacessível. | W: log e estados antes/depois. | C1 |
| T03 | Pausar/retomar e perda de rede | Não iniciar novo envio com pausa; operação já iniciada pode concluir; reconciliação se incerta. Perfil e fila preservados, diagnóstico útil, sem repetição cega. | S/W: IDs e estados. | C1 |
| T04 | Missão natural 10 oficinas em Fortaleza/CE | Segmento, UF, cidade, meta e prioridades preenchidos corretamente; execução única conforme intenção; sem gastar se entrada inválida/fora da cota. | S/W: formulário e retorno. | C1 |
| T05 | Lead real sem site identificado + rota válida | Enfileirar automaticamente se identidade, evidência e score configurado satisfazem a regra. Sem revisão humana normal. | W: evidências em amostra. | C1 |
| T06 | Site existente, identidade ambígua, telefone inadequado ou repetido | Excluir da oferta de novo site automática ou indicar motivo; preservar registros; não confundir desconhecido com ausência. | S/W: casos e contagens. | C1 |
| T07 | Meta não alcançada ou Gemini/Tavily indisponível | Concluir parcial ou falhar com explicação, sem inventar empresas. Próximas buscas não repetem já contactados. | S/W: rejeições, consumo. | C1 |
| T08 | Autorização válida / inbound elegível; caso sem autorização ou revogada | Somente destino elegível e consentido avança; nenhuma saudação na falta de permissão; vínculo exato ao número/conta. | S/W/P: referência de consentimento sem conteúdo privado. | C2 |
| T09 | Envio de teste, entrada imediata e repetição do evento | Uma mensagem efetivamente enviada; entrada registrada; uma resposta contextual; não duplicar saudação. "Enfileirada" não equivale a enviada/entregue. | S/W: dois aparelhos + IDs. | C2 |
| T10 | Consulta não localizada, LID divergente, envio incerto | Até três consultas para falha comprovadamente anterior ao envio; espera 30/90s; recuperar por entrada válida/ação explícita. Divergente ou incerto nunca se repete sozinho. | S/W: comportamento/reconciliação. | C2 |
| T11 | Saudação, perguntas de preço e objeção | Português natural, responde à dúvida real, sem exigir "Serviços:", sem repetir pergunta resolvida, preço/escopo corretos. | W: roteiro cego com 5 perguntas. | C2 |
| T12 | Pedido "quero uma prévia" com briefing suficiente | Tarefa de produção inicia sem nova mensagem; se faltar dado relevante, uma pergunta contextual; não trata diferencial como produto. | S/W: task ID e histórico. | C2/C3 |
| T13 | Áudio legível e áudio incompreensível | Transcrição ativa por padrão salvo configuração explícita; resposta exclusivamente escrita; incerteza com alerta, não apresenta interpretação inventada. | S/W: transcrição conferida e alerta. | C2 |
| T14 | Aceite claro em texto/áudio, inclusive falha da confirmação enviada | Alerta de intenção antes do envio; persiste ao recarregar/reiniciar; agente para naquele chat; contexto e handoff. Não exigir frase exata ou pagamento. | S/W: alerta e status. | C2 |
| T15 | "Quanto custa?", "vou pensar", "não quero contratar", pedido de pessoa | Dúvida não é aceite; recusa cancela retornos; solicitação humana transfere; agente não retoma decisão deliberada. | S/W: histórico. | C2 |
| T16 | Follow-up elegível sem nova entrada | Um retorno no limite existente (4h comercial/90s lab), respeitando janela, pausa, recusa e novas mensagens; sem insistência. | S/W: relógio simulado e tempo real quando viável. | C2 |
| T17 | Três ramos distintos: confeitaria, barbearia, oficina (propostos) | Nome, produtos, diferenciais e imagem do ramo coerentes; design legível, sem fatos inventados; responsivo em 1080/390px; CTA visível e coerente com a demonstração; não inserir contato real para testar. | S/W: capturas e avaliação humana amostral. | C3 |
| T18 | Qualidade reprovada, parecer inválido ou imagem alterada | 7 notas ≥85, média ≥90, nenhuma falha e aprovação explícita exigidos; reprovação não publica nem envia; até 6 tentativas/ciclo, depois alerta e ação autorizada. | S/W: parecer e hashes. | C3 |
| T19 | Netlify não configurado, cota, HTTPS demorado, POST incerto | Sem imagem isolada/URL falso. Estado visível; apenas verificação segura pode repetir. Sem compras/dados pessoais no demo. | S: mocks; W/P: teste de deployment deliberadamente autorizado (dados fictícios). | C3 |
| T20 | Entrega bem-sucedida de prévia | Imagem do HTML aprovado + URL HTTPS verificável em uma entrega; abrir no celular; nenhum pagamento/publicação definitiva. | W/P: captura, link e evidência do hash. | C3 |
| T21 | Duas conversas paralelas, uma falha ou handoff | Segunda conversa continua; sem troca de memória/número; nenhum trabalho perdido. | S/W: dois contatos controlados (não abrir conta nova). | C2/C4 |
| T22 | Isolamento do laboratório | Número próprio, reuso controlado, teste não consome contatos comerciais, não cria venda nem cobra; quando prévias online estiverem autorizadas, demonstrações do lab podem publicar e consumir créditos Netlify. Não tratar lab como prova de venda comercial. | S/W: comparação de contagens. | C2 |
| T23 | Cinco dias de piloto autorizado | Registrar entradas, enviados, respostas, interessados, prévias, aceite, intervenções e falhas; sem ocultar baixa conversão ou falha. | P: diário redigido. | C4 |
| T24 | Instalação limpa e upgrade/rollback | Build reproduzível, release Windows inicia e carrega UI, cópia de dados/backup recuperável; sem dependências locais ou segredos no artefato. | W/CI: checksum, log e checklist. | C5 |

### Avaliação de conversa (rubrica simples, 0–2)
Para T11/T13/T14/T15: avaliar cada resposta em compreensão da intenção, linguagem natural e concisão, respeito ao contexto, precisão dos termos e próxima ação. 0 = falha, 1 = aceitável, 2 = boa. Meta proposta ≥8/10 por cenário; erro de preço, destinatário, falso aceite ou continuidade após recusa reprova independentemente da pontuação. Fazer pequena bateria com frases variadas, sem ensinar o roteiro ao agente durante o teste. Revisão de qualidade visual real por humano é amostragem do sistema de avaliação durante a estabilização, não uma exigência de aprovação de cada site no fluxo comercial.

## 7. Metodologia para encontrar e corrigir defeitos
**Um ciclo de engenharia por problema comprovado, não uma nova leva de ideias.**

1. Registrar: versão/commit, data, ambiente, conta/canal (mascarado), estado do banco e filas, passo mínimo, resultado esperado, resultado obtido, evidência redigida; indicar se efeito externo pode ter ocorrido.
2. Classificar: regra funcionando corretamente (por exemplo ausência de consentimento, expediente, quota, cota de deploy), condição externa, configuração, defeito ou pedido de nova função. Uma regra não é automaticamente bug.
3. Diagnosticar primeira fronteira que falhou: UI → API → persistência → worker → provedor → recibo → estado. Não corrigir somente sintoma visual.
4. Escrever/reutilizar teste que falha antes da correção. Isolar fixture/DB/contas, não testar em produção com chamadas inesperadas.
5. Fazer menor alteração possível. Não mudar política, timeout, score, prompt, schema ou dependência global sem evidência. Proteger caminhos adjacentes com regressão.
6. Rodar primeiro testes afetados; depois suíte completa, Node, build e smoke no gate. Se o teste original já passa, investigar diferença Windows/real em vez de alterar por tentativa.
7. Validar no mesmo ambiente que apresentou o problema. Consolidar correções aprovadas num patch, com commit pequeno e changelog. Nenhuma versão nova para cada print.
8. Revisão final: confirmar que o defeito sumiu e a capacidade existente não regrediu. Atualizar a matriz de casos com evidência, não declarar "100% funcional" por intenção.

| Severidade | Exemplos | Regra |
|---|---|---|
| P0 — crítico | Perda/corrupção de dados, vazamento de credencial, destinatário incorreto, mensagem sem autorização, duplicação externa confirmada, cobrança/ publicação indevida. | Pausar rota afetada imediatamente; bloquear release; investigar/reconciliar; backup. |
| P1 — bloqueador | Servidor não inicia, QR válido não restaura por defeito, comercial não responde no caso elegível, prévia não sai quando aprovada e hosting verificado, aceite sem alerta, tarefa perdida. | Corrigir antes do próximo gate; reproduzir e provar correção. |
| P2 — degradação | Baixo rendimento recorrente com orçamento/evidência adequados, linguagem robótica, qualidade visual insuficiente, latência excessiva verificável. | Corrigir se viola caso de aceitação; agrupar. Não aumentar escala para mascarar. |
| P3 — melhoria | Nova tela, novo personagem, design adicional, modelos, personalização SaaS. | Backlog pós-Beta, sem implementação. |

Incidente externo: não repetir automaticamente operação de resultado incerto. Marcar estado observado, conferir recibo/aparelho ou dashboard, só autorizar nova tentativa quando comprovadamente não executou. Falha de um lead não justifica reset do banco ou reconfiguração geral.

## 8. Observação de campo e indicadores (sem construir dashboard novo)
Planilha ou tabela manual a partir de contagens existentes; não adicionar telemetria nesta fase. Medir por missão, segmento, data e canal, sem publicar dados pessoais.

| Indicador | Definição |
|---|---|
| Descobertas únicas | Empresas únicas encontradas, não resultados brutos/duplicados. |
| Qualificados | Identidade elegível, rota e ausência de site comprovada dentro da investigação; registrar causas de descarte. |
| Elegíveis para contato | Qualificados com autorização válida e canal em condições. |
| Enviados confirmados | Saída efetivamente registrada; pendentes/incertos separados. Não inferir entrega/leitura a partir do ID. |
| Respostas | Conversas com entrada válida; taxa = respondentes / enviados confirmados da mesma coorte. |
| Interessados / prévias | Pedidos de prévia, prévias aprovadas e entregues, falhas e tempo de pedido→entrega. |
| Aceites | Intenção inequívoca registrada, independentemente da confirmação enviada; separar de pagamento. |
| Pagos | Recebimentos conferidos, não promessas. |
| Intervenções | Quantas conversas precisaram de ação antes do aceite e motivo (cliente pediu humano, bloqueio, falha); distinguir intervenção rotineira de exceção. |
| Custo | Consultas, tokens quando disponíveis, créditos de hosting e demais valores reais; desconhecido não é zero. |
| SLA observado | Latência de resposta e produção (mediana e p90 se amostra suficiente), não prazo prometido; contar filas e dependências. |

### Metas de engenharia propostas, não benchmarks de mercado
- 0 P0, 0 P1 em aberto; 0 envio sem autorização ou ao número errado, duplicidade, cobrança indevida.
- 100% dos aceites inequívocos dos testes (incluindo áudio) com alerta persistente e pausa da conversa; 100% das falhas de qualidade bloqueiam a entrega.
- 100% dos casos obrigatórios T01–T24 executados/aprovados em seus ambientes definidos, ou não aplicável justificado por canal fora do piloto. Não marcar simulação como execução real. Se P ainda não é possível, não fechar Beta.
- Amostragem inicial: revisar até 10 leads por missão, em 3 missões. Meta ≥90% qualificações corretas segundo evidência observável; sempre 0 identidade incorreta/contato divergente enviado. Não perseguir rendimento diminuindo os critérios. Separar ausência de candidatos de bug de busca.
- Conversas de caminho normal do piloto não exigem aprovação repetida, análise manual ou produção manual. Registrar taxa de intervenção real; exceções documentadas são aceitas.
- Pelo menos 5 dias úteis de operação acompanhada sem incidentes bloqueadores não resolvidos. Repetir período suficiente após correção de P0/P1 que afete o fluxo.
- Metas iniciais sugeridas de referência, a calibrar com os testes: resposta em até 3 minutos quando elegível (considerar fila, intervalo configurado e provedor); prévia em até 15 minutos em condições normais com qualidade/HTTPS, medir e alertar se ultrapassar, nunca pular auditor. O deploy pode ter sua própria janela de verificação. Não prometer isso ao cliente antes de medir.

Conversão depende da demanda, oferta, canal e público. Não confundir sistema estável com vendas garantidas. R$99 é faturamento bruto de uma criação, não lucro. Antes de escalar, medir custo por lead elegível, por prévia e por venda paga (incluindo manutenção/tempo humano). Não aumentar orçamento nem adquirir serviços sem decisão do proprietário. O limite local de prévias é atualmente 10 por mês por padrão, ajustável 1–20: é um teto operacional real a avaliar no piloto, não aumentar por reflexo. Usar o limite existente de chamadas e tentativas.

## 9. Piloto comercial prudente
- Começar com um segmento e uma cidade por missão; sugestão inicial para comparar comportamento dos templates: confeitaria, barbearia, oficina. Não assumir que essas categorias ou cidades são as mais lucrativas; a escolha é deliberadamente pequena e reversível. Depois ampliar para mercado escolhido com dados. Preferir 10 qualificados por missão e até 5 contatos autorizados/dia inicialmente; não confundir meta de pesquisa e envio.
- A origem mais prática da demanda autorizada é o cliente iniciar uma conversa por anúncio ou link de oferta, ou preencher formulário/aceitar contato de modo claro. Importar apenas autorizações comprovadas com referência, data e número; respeitar retiradas. A fila de descoberta não é lista de envio. Validar a jornada de entrada de um contato real antes de investir em tráfego; não mudar motor de pesquisa por causa de baixa taxa de autorização.
- Usar o mesmo canal/conta que Gabriel já validou no laboratório; testar alcance e termos do canal antes de usar comercialmente. A alternativa oficial é preferível para operação durável; nenhuma obrigação de reconfigurar hoje se desnecessário.
- Operar em janela comercial existente (segunda a sexta 9h–18h, sábado 9h–12h, relógio local, salvo configuração vigente) e manter servidor ativo. Não alterar cadência para mascarar volume. Separar horários do lab e comercial. Manter pausas e controle sobre custos.
- Inicialmente verificar abertura, conta, fila, pendências, cota e último estado no início do dia. Durante o dia assumir apenas alertas pertinentes; no fim, conciliar estados incertos, anotar totais e confirmar que nenhum trabalho ficou silenciosamente parado.
- A inspeção do caminho atual revela que o laboratório também pode chegar a preview_hosting.publish quando uma prévia é solicitada; a ativação no painel pede autorização para demonstrações no laboratório e pode gastar créditos do Netlify. Portanto em C2 não liberar deploy real sem conferir a configuração e autorização; testar a entrega completa em C3 com orçamento reservado, identidade fictícia e ação deliberada. Não tratar protótipo público por link aleatório/noindex como privado de verdade. Sem credenciais, telefone pessoal, informações sensíveis, portfólio falso ou conteúdo não autorizado. Produto final/domínio não são comprados automaticamente.

## 10. Eficiência de tokens e controle de versões
Não carregar toda a conversa em cada sessão. Este plano, o estado do último gate e um relatório curto do defeito são o contexto principal. Consultar plano histórico/documentação detalhada só quando houver conflito. Em cada interação com IA:
- proporcionar um recorte reproduzível, ID do caso e evidência; recuperar módulos apenas relacionados;
- usar uma única sessão de diagnóstico/correção por grupo coeso; agrupar P2, não abrir novas versões a cada falha;
- exigir diff mínimo e relação de arquivos; nenhuma nova feature ou refatoração cosmética;
- testes direcionados primeiro; full CI e build ao fechar o gate/patch;
- evitar repetir buscas, deploys, avaliações e áudio reais. Fixtures e mocks reproduzem a maioria dos defeitos; usar serviço real só para validar fronteira externa necessária;
- parar se a causa não puder ser reproduzida, se houver risco de perda/deduplicação, ou se depender de credencial/hardware/conta real. Solicitar somente dado mínimo, sem token, sessão ou log bruto.

### Protocolo para novas conversas (copiar/colar)
> Trabalhe no LeadFlow v14.12, commit 745f53a9ea10bca6733b4c512275c02c2b0ed612 ou último patch aprovado registrado. Siga LEADFLOW_PLANO_DE_CONCLUSAO_ALPHA_2027.md, gate [C#], caso [T##]. O objetivo é corrigir [resultado observado] para atingir [resultado esperado]. Não adicionar funções, reescrever arquitetura, alterar credenciais, base de dados ativa, autorização de contato nem design do sistema. Primeiro reproduza, identifique a fronteira e crie/execute regressão. Faça a menor alteração, teste cenário principal e negativos próximos. Informe causa, arquivos, resultado dos testes reais vs mocks, limitações e passos para validar no Windows. Não publique/ envie mensagens reais, compre serviços ou apague dados por conta própria. Se o caso já passa, não modifique o projeto.

### Registro único do andamento (atualizar após cada gate)
| Campo | Estado atualizado |
|---|---|
| Versão base congelada | v14.12 / 0.2.0a9 / SQLite 28; main intacta |
| Candidata de estabilização | Alpha 0.2.0a11, branch alpha-c2-c3-atendimento-qualidade |
| Commit de código testado | 2a9545036ee799e4825e2aa2f3d7c2b3229e3e02; base C0/C1 c41741547f83625de5a0b9ea86c877dca6579ad4 |
| Último CI | C0/C1: sucesso 50695684409; C2/C3: sucesso 50697829762 (smoke UI + seis capturas de prévias) |
| Validação relatada pelo dono | Agentes funcionando na versão anterior — escopo e versão instalada a registrar |
| Gate atual | C0–C3: engenharia e ensaios S concluídos; homologação W/P ainda pendente, não Beta |
| Próximo caso | Homologação Windows T01/T02; missões T04–T07; laboratório e prévias T08–T22, depois C4/C5 |
| Achados corrigidos | A01–A06 com as limitações do registro C2/C3; banco, retomada, deduplicação, inbound, produção isolada, orçamento e veto estético |
| Testes locais | 401 Python aprovados, 1 ignorado, 5 subtestes; 15 Node aprovados, 1 ignorado; build frontend e wheel aprovados |
| Limitações | Chromium local bloqueado pelo ambiente, smoke UI e prévias na CI Ubuntu aprovados; DPAPI, sessões externas, avaliação humana e Windows pendentes |
| Backlog | Planos históricos preservados e funcionalidades novas congeladas |
| Decisões a confirmar | Oferta exata, conta/canal, estado Netlify, limites e orçamento existentes — manter sem alterações automáticas |
| Próximo release | Somente após gates; candidata Alpha isolada. Não promover a main antes da validação |

Para cada caso: ID | data | ambiente S/W/P | esperado | obtido | ok/falha/bloqueado | evidência | responsável | patch se houver. Para cada dia: missão | data | descobertos | qualificados | elegíveis | enviados | respostas | pedidos | entregas | aceites | pagos | intervenção/custo/falha. Sem novas ferramentas de gestão.

## 11. Distinção de maturidade, encerramento e backlog
- **Alpha atual:** funcionalidades implementadas e CI verde; primeira operação relatada. Integrações externas e estabilidade repetida ainda precisam de comprovação.
- **Beta local controlada:** após C0–C5, versão identificável (sugestão de nome 0.2.0-beta.1, a decidir na release). Pronta para operação acompanhada, não para escala ilimitada nem distribuição pública como produto comercial completo. Manter Alpha se o canal, a segurança ou o gate estiverem bloqueados.
- **Versão estável inicial:** somente após operação comercial sustentada e evidências de confiabilidade, segurança, custos e suporte no ambiente-alvo. Sugestão: 20 dias úteis após Beta, sem P0/P1 em aberto e sem mudança de escopo, com ajustes mínimos. Não prometer data ou faturamento. Avaliar se a rota oficial cumpre todo o fluxo necessário antes de disponibilização ampla.

Backlog congelado: multiempresa/SaaS/login, assinaturas/comissão/licenças, pagamento automático/Pix/conciliador, domínio e DNS, publicação definitiva e pós-venda integral, novos modelos/local LLM, novos canais, agent office melhorado, personalização avançada de sites, painel financeiro expandido, marketing/marketplace/curso, automação arbitrária de navegador e hospedagem alternativa. Não excluir funcionalidades existentes, só impedir expansão até validar o propósito.

**Definition of Done:** um operador consegue iniciar a agência na versão congelada com conexão e dados preservados; o sistema encontra e qualifica com evidências, processa contatos elegíveis e autorizados, responde com contexto inclusive a áudio transcrito, prepara demonstração e entrega exclusivamente imagem + URL após aprovação independente e verificação; acompanha dentro dos limites; detecta intenção de compra e sinaliza o responsável claramente, sem cobranças indevidas, mesmo após reinício. O operador assume o aceite e finaliza manualmente. Casos excepcionais seguros são rastreados e não se perdem. Windows, regressões, CI e piloto têm evidência. A release é limpa e reversível. O sistema não precisa de mais funções para cumprir esse propósito.

## 12. Referências internas e retomada
- LEADFLOW_PLANO_MESTRE_v14.md — decisões operacionais mais recentes, especialmente v14.11 e v14.12.
- LEADFLOW_PLANO_MESTRE_v12.md — histórico v11/v10, sete especificações reconciliadas, F.13–F.20 e roadmap G. LEADFLOW_PLANO_MESTRE_v13.md — escritório 3D e fase comercial anterior.
- LEADFLOW.zip — auditorias e especificações de simplificação, envio guiado, automação e identidade grafite/âmbar; a versão histórica não prevalece sobre o contrato atual.
- README.md, CHANGELOG.md, docs/ARQUITETURA.md, docs/RISCOS.md (historicamente datado), AGENT_SKILLS.md, QUALITY_SKILL.md — referência técnica e de produto. Relatórios RELATORIO_ESTABILIZACAO.md, RELATORIO_TESTES_V14_9/10/11/12.md — evidências históricas dos testes e limitações.
- Repositório e execução de CI acima — confirmação atual por consulta ao GitHub.

**Próxima ação:** homologar C0–C3 no Windows do operador na candidata 0.2.0a11, sem reset ou troca de credenciais. Registrar três missões reais, laboratório com segundo celular, três prévias (quando publicação autorizada), aceite e alertas; corrigir somente bloqueadores de evidência. C4 e C5 permanecem pendentes; não declarar Beta antes dos gates. 


### Registro da rodada C0/C1 — 20/12/2026
- Relatório técnico: https://github.com/GabrielJalmeida/leadflow/blob/c41741547f83625de5a0b9ea86c877dca6579ad4/docs/CONCLUSAO_C0_C1.md
- Três missões controladas: Fortaleza/oficinas 10 de 10, Recife/confeitarias 10 de 10, Belém/barbearias 6 de 10; 26 números únicos, 90 chamadas de busca reservadas (simulação), sem mensagens reais.
- Servidor sem painel, pausa, reinício, erro de provedor e cota exercitados com dados fictícios; publicação final antiga bloqueada com alerta humano e sem rede.
- Não estabelecer valores comerciais ou limites novos: confirmar os já configurados no computador do operador.
- CI da candidata aprovado, job verify: https://github.com/GabrielJalmeida/leadflow/actions/runs/50695684409 (instalação de dependências, testes Python/Node, build frontend e smoke com Chromium). O pacote ZIP foi criado antes desse resultado; o registro local acompanha os testes da criação do pacote.


### Registro da rodada C2/C3 — 20/12/2026
- Implementações e roteiro: `docs/CONCLUSAO_C2_C3.md` na branch `alpha-c2-c3-atendimento-qualidade`. Base C0/C1 preservada.
- Atendimento receptivo explícito sem missão ativa; referência do pedido, nenhum primeiro contato criado, não responde a conversas pessoais desconhecidas, não reabre opt-outs nem vincula números ambíguos.
- A02 cota diária compartilhada; A03 entrada direta; A04 produção independente do transporte; A05/A06 nota estética obrigatória >=8 além das sete dimensões e evidência da revisão correspondente ao HTML/JPEG (não reutilizar parecer antigo em entrega futura). Sem alteração do contrato de pagamento.
- S: 401 Python aprovados, 1 skip; 15 Node aprovados, 1 skip; build web aprovado. T17: script reproduzível para três nichos e seis capturas em Chromium na CI. W/P: falta validar o segundo celular, áudio real, abertura de link verificado no celular, qualidade humana de três páginas reais, reinício e missões reais; não simular conclusão de vendas nem tratar resultado técnico como Beta.
- CI C2/C3: [execução 50697829762](https://github.com/GabrielJalmeida/leadflow/actions/runs/50697829762), commit de código testado `2a9545036ee799e4825e2aa2f3d7c2b3229e3e02`, todos os passos aprovados, incluindo smoke UI e as seis capturas T17 de três ramos (confeitaria, barbearia, oficina). Artefato: [preview-evidence-c3](https://github.com/GabrielJalmeida/leadflow/actions/runs/50697829762/artifacts/17394952406). Disponível também no ZIP. Chromium local foi tentado mas a política do sandbox impediu abertura do socket; evidência visual veio exclusivamente da CI.
- Inspeção visual automatizada/assistida das capturas: imagens dos nichos corretos, títulos e CTA legíveis, ausência de cortes evidentes; ainda há composição repetitiva em alguns blocos e espaço ocioso no banner da confeitaria. Não equivalem a nota humana >=8/10, nem a parecer real do Gemini. A aceitação humana de três demonstrações reais é parte explícita do gate C3.

### Registro C4 — 20/12/2026 · Alpha 0.2.0a12
- Defeito real relatado: seis tentativas de prévia no laboratório sem aprovação, HTTP 400 do Gemini.
- Reprodução técnica: nome de campo `type` em `Design` corrompido na conversão do esquema REST. Corrigido; HTTP 400 agora bloqueia após a primeira rejeição e identifica a etapa. Veto independente, imagem + link, banco 28 e configurações preservados.
- Regressão: 403 testes Python aprovados (1 skip DPAPI Windows), 15 Node aprovados (1 skip), wheel a12 gerado. Testes na fronteira HTTP com transporte e provedores simulados; sem confirmação ao vivo do Gemini/Netlify/WhatsApp.
- Repetir a prévia do laboratório pela ação Revisar novamente e confirmar imagem + link no segundo celular. C4 continua aberta, nenhuma progressão para Beta. Detalhamento: `docs/C4_HTTP400.md`.

### Registro C4 — 20/12/2026 · Alpha 0.2.0a13
- Reteste a12 comprovou que o Gemini já gera parecer, mas repetiu críticas de foto de escritório e estrutura para artesanato.
- Corrigidos truncamento do parecer enviado à produção, ausência de contexto de plano, foto genérica para nicho desconhecido e colapso da composição sem foto. Novas tentativas aplicam variação material e preservam histórico explícito de revisão manual; veto inalterado.
- Sem nova integração ou migração. Nenhuma aprovação visual real inferida. C4 continua aberta; retestar a última prévia no laboratório. Detalhamento: `docs/C4_REVISAO_PRODUCAO.md`.

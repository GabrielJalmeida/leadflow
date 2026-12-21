# C2 + C3 — Candidata Alpha 0.2.0a11

Data: 20/12/2026. Base: C0/C1 `c41741547f83625de5a0b9ea86c877dca6579ad4`. Escopo congelado: atendimento e entrega de demonstração; nenhuma nova integração, pagamento, compra, domínio ou redesign geral.

## Correções

- C2 / A03: novos pedidos comerciais explícitos pela conversa local não exigem uma empresa previamente pesquisada. O conector e o backend filtram mensagens novas, verificam identidade do remetente, excluem grupos, mensagens próprias, mensagens vencidas, recusas e assuntos pessoais/ambíguos. Um contato novo é provisório, sem inventar identidade, segmento, ausência de site ou busca. A referência do pedido é registrada. Número já vinculado, revogado, arquivado ou ambíguo não é reativado. Reaproveita cadastro conhecido sem sobrescrever evidência; não cria saudação inicial nem consome cota de primeiros contatos. O nome declarado pelo interessado pode completar o cadastro provisório sem atestar identidade externa. Os horários, pausa, limite de frequência e janela de 24h permanecem.
- C2 / A04: a etapa lenta de criação, auditoria, renderização e hospedagem roda em uma única thread independente, com conexão SQLite própria e controle de sessão; o loop de transporte atende outras conversas elegíveis. Renderização usa página separada do navegador, sem competir pelo semáforo de envio. A entrega continua no loop de transporte, nunca no produtor, e revalida autorização, pausa, conta e janela. Trabalhos interrompidos antes de envio podem ser retomados; envio incerto não é reenviado sozinho.
- C3 / A02: planejamento e revisão visual passam a consumir a mesma cota diária Gemini já usada pelo atendimento; sem orçamento suficiente para duas chamadas, aguarda sem consumir tentativa. Se a segunda chamada ficar indisponível por concorrência, mantém a prévia bloqueada sem parecer inventado. Contagem conservadora de chamadas reservadas, inclusive falhas.
- C3 / A05–A06: a instrução calibrada pelo Muse passa a ser regra verificável: nota estética inteira >=8/10 além das sete notas >=85, média >=90, ausência de defeitos, veredito explícito e métricas técnicas. A autorização de entrega exige evidência da revisão vinculada aos hashes do HTML e JPEG, duas referências e métricas desktop/mobile; parecer antigo sem o novo campo não é reutilizado em um novo envio. Histórico preservado. Netlify só recebe o artefato que passou; só sai imagem + URL do artefato com HTTPS verificado. Sem aprovação, quota, publicação autorizada ou link, nada é enviado. Até seis tentativas de revisão; a cota diária é respeitada. As referências originais e skills da C0/C1 foram preservadas.
- Mantidos recebimento de áudio/transcrição padrão e resposta exclusivamente textual, intenção de fechamento com alerta (inclusive em áudio), pausa por recusa ou pedido humano e lembrete único. Não citar nome do proprietário espontaneamente. Nenhum novo provedor.

## Evidência de engenharia (S — simulação)

| Caso | Verificação |
|---|---|
| T08–T10 | Entrada independente de missão, negativa/expirada, deduplicação, mesmo número, proteção de vínculo, lookup, entrega incerta e recuperação. |
| T11–T16 | Testes existentes de diálogo, briefing e pedido de prévia, áudio, intenção de compra, alerta e handoff, recusa, pessoa e follow-up. |
| T17 | Três demonstrações fictícias (confeitaria, barbearia, oficina) e seis capturas previstas pelo script `scripts/smoke_previews.py`; verifica layout, imagem, âncoras, CTA e contraste. O script roda na CI com Chromium. Não representa geração real Gemini nem avaliação estética humana. |
| T18–T20 | Testes de veto por nota estética, parecer inválido, limite, link ausente, POST incerto, aprovação e envio conjunto simulado, integridade da revisão. |
| T21 | Uma produção lenta não bloqueia resposta da segunda conversa; sessão/conta e memória isoladas. Ainda existe serialização do transporte e de parte das chamadas de atendimento/áudio. |
| T22 | Laboratório com segundo número próprio simulado, fora de horário, sem cobrança/contato comercial; reuso e envio incerto protegidos. |

Executados localmente: 401 testes Python aprovados, 1 skip; 15 testes Node aprovados, 1 skip (Chromium não presente localmente); frontend TypeScript + Vite compilado. A CI é evidência separada (consultar execução da branch). Não foram enviados WhatsApps reais, usados tokens reais, publicados sites reais nem cobrados valores. Não foram redefinidas credenciais ou base. Esquema 28 preservado. Não há teste de ponta a ponta em aparelhos Windows reais nesta rodada.

## W/P — homologação pendente (não é Beta)

1. Backup da base ativa e fechamento da versão anterior. Extrair a candidata, manter o mesmo usuário, dados locais e cofre; iniciar com `Iniciar-LeadFlow.cmd`. Conferir WhatsApp local, oferta, Gemini, horário, fila e limite, sem reset.
2. No seu segundo número próprio: iniciar laboratório; perguntar em linguagem natural valor, escopo, prazo e objeção; pedir prévia com negócio/serviços; enviar áudio legível e outro incompreensível; confirmar intenção de contratar. Conferir histórico, textos e alerta claro. Testar recusa e pedido humano em sessões separadas. Envio incerto exige conferir e reconciliar, nunca reenviar às cegas.
3. Para validar entrada direta, usar outro número próprio/consentido sem vínculo de lab; mandar pedido claro de criação de site em horário comercial. O sistema não responde a cumprimentos isolados de desconhecidos. Conferir que não alterou busca/cota de prospecção. Duas conversas autorizadas simultâneas, uma em produção e outra em atendimento.
4. Somente se Netlify estiver configurado e prévias online estiverem autorizadas e dentro da cota: ensaiar três segmentos solicitando a prévia. Abrir o link no celular, comparar com captura e referências, pontuar manualmente (estética >=8/10, sem falhas) e registrar resultado. A demonstração não equivale ao site final. Se não houver credenciais/autorização, bloquear T20 sem tentar publicação.
5. Rodar piloto C4 e gate C5 somente depois de resolver falhas P0/P1 e registrar evidência W/P da operação. C0/C1 ainda têm homologação Windows e missões reais pendentes. Não promover esta candidata para Beta.

**Decisões:** entrada automática somente para manifestação comercial explícita; abertura pessoal, vaga ou numérica ambígua não é comercializada. A cota Gemini existente foi estendida à revisão em vez de criar outro controle. Não se alterou o renderizador geral nem se adicionou feature de estética não comprovada; a auditoria é mais exigente. As validações humanas continuam necessárias para confirmar a qualidade das páginas reais.


## Resultado CI — verificado após o commit de código
- [Execução 50697829762](https://github.com/GabrielJalmeida/leadflow/actions/runs/50697829762), commit `2a9545036ee799e4825e2aa2f3d7c2b3229e3e02`: todos os passos concluídos com sucesso (401 Python, 1 skip, 15 Node, 1 skip, build, Chromium, smoke UI, smoke prévias). Wheel local 0.2.0a11 compilada. O Chromium local foi bloqueado por operação de socket; não reproduzir isso como defeito do software.
- T17: seis verificações completas, 1080 e 390 px. Alturas desktop/mobile: confeitaria 1960/1938, barbearia 1465/1998, oficina 1663/1997. Todas: sem overflow, um H1, nenhuma imagem/âncora quebrada, CTA e contraste aprovados. [Capturas CI](https://github.com/GabrielJalmeida/leadflow/actions/runs/50697829762/artifacts/17394952406).
- Inspeção das capturas: fotografia pertinente, sem recorte evidente de texto; layouts conservam elementos repetitivos e o banner de confeitaria deixa espaço ocioso. Não afirmar que são sites esteticamente aprovados: demonstrações determinísticas, sem Gemini, sem julgamento humano. Manter a validação dos três exemplos reais.
- Não há nova versão de código após o commit testado; registro de resultado é documental.

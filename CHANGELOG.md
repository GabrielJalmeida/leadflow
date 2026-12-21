### C4 — Correção de revisão Alpha 0.2.0a13 · 20/12/2026

- Produção recebe parecer integral, notas, problemas e plano real de revisões anteriores, inclusive nova rodada manual.
- Bloqueia repetição de composição recusada, remove imagem incompatível e oferece três composições distintas mesmo sem foto.
- Referências internas são usadas para princípios; sem criação automática de fotos inexistentes. Mesma régua de aprovação, banco 28 e sessão QR.
- Registro: [C4 revisão](docs/C4_REVISAO_PRODUCAO.md).

### C4 — Correção pontual Alpha 0.2.0a12 · 20/12/2026

- Corrigida a serialização do esquema enviado ao Gemini: o campo de tipografia `type` agora preserva seu objeto de esquema e enumeração.
- Requisição HTTP 400 interrompe imediatamente a revisão, com alerta da etapa e retomada manual; não repete seis requisições inválidas.
- Preservado o veto independente, a publicação somente após aprovação e o envio conjunto de imagem e link. Nenhuma mudança em banco, sessão QR, configuração ou interface.
- Testes de regressão exercitam o cliente HTTP real com respostas simuladas para os dois estágios; detalhes em `docs/C4_HTTP400.md`.

### C2–C3 — Candidata Alpha 0.2.0a11 · 20/12/2026

- Atendimento receptivo local de pedidos comerciais explícitos, inclusive sem missão de busca; proteção de números, opt-outs e dados provisórios.
- Produção e hospedagem de prévias em segundo plano, sem bloquear a fila de outras conversas elegíveis; sem transporte no produtor.
- Auditoria estética explícita >=8/10, sete notas e evidência exata de imagem/HTML; cota Gemini compartilhada, sem envio de prévia incompleta.
- Ensaios offline e roteiro de homologação C2/C3 em `docs/CONCLUSAO_C2_C3.md`. Alpha, não Beta. Banco esquema 28 preservado.

### C0–C1 — Candidata Alpha 0.2.0a10 · 20/12/2026

- A base explicitamente selecionada nunca é substituída pela detecção de bancos legados. Troca/restauração exige retomada explícita da agência; backup e histórico são preservados.
- Publicação final automática de ofertas antigas interrompida: aceite gera fechamento humano; registros legados pendentes ficam preservados para conciliação. A publicação de prévias aprovadas permanece independente.
- Triagem automática não reinsere números já vinculados ao WhatsApp local ou registrados no histórico de contatos. Mantidas as exigências de identidade, ausência investigada de site, rota e autorização.
- Testes simulados de três missões, meta de dez cada, cotas, falha de provedor, recuperação e execução do servidor sem navegador. Veja [relatório C0–C1](docs/CONCLUSAO_C0_C1.md).
- SQLite continua no esquema 28; sem mudança de integração/credenciais/QR. Validação no Windows e com contas reais ainda pendente.

### v14.12 — Publicação do código-fonte no GitHub · 19/12/2026

- README atualizado na apresentação original; publicação limpa do fonte, testes e documentação atual.
- Catálogo público com 20 pranchas ilustrativas originais no lugar das imagens de terceiros de pesquisa interna; critérios de aprovação preservados.
- Sem arquivos de ambiente, dados de operação, credenciais, dependências instaladas ou builds.

### v14.12 — Recuperação do atendimento WhatsApp local · 15/12/2026

- Consulta exata por telefone/LID confirmado e reaproveitamento da rota comprovada por entrada recente da conversa vinculada.
- Consulta falhada antes do envio: até três tentativas (30/90 s mínimos), sem intervenção imediata; divergência de identidade e entrega incerta não são repetidas automaticamente.
- Estado lookup_hold separado de transferência humana: uma nova mensagem autorizada pode retomar o comercial; recusa, fechamento, retirada de autorização e pausa humana continuam respeitados.
- Alertas antigos e novos com devolução explícita ao agente após contato manual e nova tentativa explícita de saudação comprovadamente não enviada. Painel de recuperação também para alerta visto.
- SQLite 28, backup aditivo; histórico, sessão, token e configurações preservados. Pacote Python 0.2.0a9.

### v14.11 — Qualidade independente, entrega indivisível e respostas escritas · 15/12/2026

- Novo agente de Qualidade: duas chamadas Gemini separadas (produção e revisão multimodal), 20 referências em sete segmentos, capturas desktop/mobile e verificações técnicas. Veto obrigatório; seis tentativas por ciclo, alerta persistente e revisão manual preservando o histórico.
- Estúdio com variações de layout e design, fotografia de abacates, produtos/diferenciais separados, validação de conteúdo e artefato. Prévia anterior aprovada pode orientar o rascunho privado de fechamento.
- O comercial só envia a imagem aprovada junto do link Netlify HTTPS que serve o HTML correspondente. Falta de configuração, rejeição ou falha mantém a tarefa sem envio parcial; não repete entregas incertas.
- Áudio recebido é transcrito; resposta exclusivamente textual. Não cita o responsável espontaneamente; identifica-o se perguntado.
- SQLite 27, migração aditiva, código-fonte completo e interface compilada; nenhum segredo ou banco pessoal incluso. Versão Python 0.2.0a8.

### v14.10 — Acompanhamento e demonstração Netlify · 15/12/2026

- Pedido natural de prévia vira tarefa real; imagens continuam, incluindo quando a hospedagem falhar ou não estiver habilitada.
- Acompanhamento único de conversa ativa e já respondida: 4 h comercial / 90 s laboratório. Respeita autorização, recusas, janela, expediente e pausas.
- Integração da API REST Netlify com autorização única, limite mensal, verificação HTTPS dos bytes e registro de deployments. Se o HTTPS demorar, a imagem segue primeiro e o link é encaminhado depois de verificado, sem duplicação. Nada de domínio, checkout ou cobrança automática.
- Prévia demonstrativa sem telefone real ou formulário, com noindex; status de produção no escritório e histórico da hospedagem no WhatsApp local. Site público por link, não protegido.
- SQLite 26: migração aditiva e backup. Credenciais existentes mantidas. Testes externos reais ainda dependem da conta e sessão locais.

### v14.9 — Qualidade dos agentes e atendimento · 15/12/2026

- Skills autorais aplicadas à direção, pesquisa, análise, comercial, produção e integração, com critérios verificáveis.
- Briefing estruturado por conversa, respostas contextuais via Gemini, reconhecimento de intenção de compra natural em texto/transcrição e regras de fallback.
- Estúdio com seis perfis de design, imagens ilustrativas geradas para os ramos, produtos/serviços separados de diferenciais e validação de prévia estática.
- Alertas de compra, transcrição indisponível, falhas de produção/consulta e entrega incerta persistidos no SQLite 25; visíveis globalmente e recuperáveis para registros anteriores. Reconciliação explícita do laboratório.
- Voz: conversão local opcional para Opus e alternativa WAV como áudio normal; texto quando síntese falha antes do despacho; sem repetição automática de entrega incerta.
- Sem alteração das permissões, credenciais, QR, ofertas ou limite de contatos. Validação automatizada, sem envio real nesta sessão.

### v14.8 — Atendimento por áudio ativo por padrão · 15/12/2026

- Transcrição e resposta por voz habilitadas automaticamente quando não existe preferência salva; não é necessário ativar manualmente em instalações novas ou atualizações sem preferência.
- Desativação explícita é preservada. Mantidas as condições de conversa vinculada, chave Gemini, cota de atendimento, pausas e fallback de texto.
- Interface e instruções atualizadas para informar o processamento pelo Gemini. Sem nova migração.

### v14.8 — Reparo de respostas do agente · 15/12/2026

- Corrige o caminho que gravava a entrada como recebida, porém não criava resposta quando o horário do WhatsApp estava mais de 60 segundos à frente do PC.
- Para conversas já vinculadas, pequenos adiantamentos (até 15 minutos) são limitados ao horário de recebimento, inclusive em áudio e no desafio do laboratório. Entradas fora da janela são sinalizadas e excluídas da elegibilidade de envio. Nenhuma alteração no consentimento, expediente ou limite comercial.
- Diagnósticos de ausência de resposta e pausas no laboratório. Seleção de áudio pela ordem de chegada, evitando que o histórico com horário errado impeça a nova transcrição.
- Sem nova migração. Mensagens anteriores não são reenviadas nem reprocessadas automaticamente.

### v14.8 — Reparo do laboratório WhatsApp · 15/12/2026

- A consulta do número próprio de teste aceita a representação brasileira legada de um celular retornada pelo serviço e identificadores LID exclusivamente quando vinculados ao telefone cadastrado. Não altera a verificação dos números comerciais.
- Novo fluxo **Iniciar pelo outro celular**: código individual recebido no número da conta conectada comprova a rota do teste e permite responder ao chat reconhecido, mesmo com falha de consulta direta.
- Cancelamentos e entregas incertas exibem diagnóstico; o teste pode ser refeito quando não existe envio em andamento ou incerto. Respostas rápidas não cancelam a saudação de teste.
- Teste isolado continua independente do expediente, sem consumo comercial. Sem alteração de esquema ou credenciais. Validação simulada e build; sem acesso a WhatsApp real.

### v14.8 — Missão inteligente, voz e laboratório comercial · 15/12/2026

- Comando natural com interpretação Gemini, JSON validado, diálogo de ajustes e fallback local para os exemplos relatados; nenhuma missão executada pelo interpretador.
- Consultas comerciais sem frase exata envolvendo canal; continuidade da descoberta por candidatos com telefone/rota e sem site, reconsideração de registros novos não qualificados, preservação dos contatos anteriores e faixa configurável de 1 a 50 buscas (40 por padrão em missões novas).
- Laboratório com número próprio separado de CRM, orçamento comercial e janela de expediente; acompanha preço, prévia e aceite simulado e mostra estado ao lado do botão.
- Canal QR recebe áudio elegível e usa Gemini para transcrição e TTS; status por mensagem, fallback de texto e transferência quando transcrição indisponível. Áudio bruto transitório, configuração de compartilhamento explícita, cota de atendimento compartilhada, migração SQLite 24 com backup.
- Testes automatizados e build frontend executados. Sem envio real, validação de credenciais, produção de executável Windows ou validação do navegador local. Leia RELATORIO_ATUALIZACAO_14_8.md.

### v14.8 — Reparo de rendimento da qualificação · 14/12/2026

- Missões automáticas de novos sites passam a interpretar a meta como quantidade de candidatos encaminhados, buscando até três vezes esse volume (máximo 100).
- Priorização de empresas com rota de contato e sem site identificado; investigação de ausência com duas buscas bem-sucedidas, sem declarar ausência em caso de falha.
- Orçamento explícito: 20 buscas por ciclo sugeridas no formulário, até 10 chamadas Gemini, sujeito às cotas e configurações existentes. Sem auditoria de sites já identificados nesse tipo de missão.
- Contagem persistida dos encaminhamentos por ciclo; limite de encaminhamento e deduplicação preservados. Confirmações de contato e atendimento sem alterações.

### v14.8 — Reparo de inicialização Windows

- A verificação da sessão QR ocorre em segundo plano. Acesso negado ao perfil não impede a abertura do aplicativo.
- Diagnóstico de acesso negado e opção explícita de vincular outra sessão, preservando o perfil antigo e mantendo a fila pausada.
- Três testes de regressão exercitam inicialização com acesso negado, isolamento do conector e criação de perfil separado.

## v14.8 · Estabilização · 14/12/2026

- Banco selecionável e criação de base vazia com preservação de preferências e histórico separado; migração SQLite 23 com backup.
- Restauração da sessão QR e dependências persistentes, pausa local persistida, tentativas limitadas de reconexão e diagnóstico do conector.
- Triagem com orçamento dividido entre descoberta e investigação; confirmação somente acionável com conexão local pronta.
- Correções de respostas rápidas durante o envio, rascunhos de missões pausadas, número indisponível e saudação comum a diferentes contatos autorizados.
- Simulação de ponta a ponta com transportes fictícios. Consulte o relatório de estabilização.

## v14.5

Verificação de Node e dependências, preparação automática pelo botão de conexão e reparador para Windows.

## v14.4 · 14/12/2026

Confirmação individual no desktop, validação da conta, lead e saudação antes da fila, com bloqueio de confirmação duplicada.

## v14.3 · Primeiro contato pelo conector QR

Em **Conversas → WhatsApp local · QR → Primeiro contato automático**, os pedidos com autorização externa registrada para a conta vinculada usam o envio direto do conector. A mensagem específica da fila tem prioridade sobre a saudação das configurações. Use `{{name}}` e `{{city}}` para personalizar. A proteção contra saudação inicial idêntica, o limite de 4.000 caracteres, os horários e as pausas continuam ativos.

Conecte o QR e registre as autorizações antes de iniciar a missão. Um rascunho já aberto não é reenviado pelo conector. A resposta ao pedido recebido pelo link da oferta mantém o texto comercial próprio. Nos demais casos, o WhatsApp Web abre o rascunho para envio manual. O aplicativo não simula teclas.

## v14.2 · 14/12/2026

Abertura de uma conversa por vez com saudação personalizada no desktop. Correspondência opcional do envio pelo QR, confirmação manual, pausa, controle de duplicatas e banco SQLite 22.

## v14.1 · 14/12/2026

- Faixa de fechamento em todas as áreas, contador no título, lista de aceites e acesso ao WhatsApp. Pendências registradas localmente continuam visíveis após reconexão ou reinício.

## v14 · 0.2.0a4 · 14/12/2026

- Primeiro contato com registros externos de autorização e opção de retirada. Migração aditiva para SQLite 21.
- Atendimento local sem o limite de três mensagens, seleção opcional de ações pelo Gemini e acompanhamento de prévias.
- Prévia privada em JPEG, revisão de serviços e criação de HTML no aceite. Aviso Assumir fechamentos no escritório. Pagamento e publicação independentes.
- Inicializador para Windows. Veja [limites e instruções](LEADFLOW_PLANO_MESTRE_v14.md).

## v13 · Em desenvolvimento · 14/12/2026

- Escritório 3D integrado aos cinco papéis do LeadFlow, com câmera, qualidade ajustável, etiquetas interativas e retorno à sala 2D sem WebGL 2.
- Triagem automática separada da permissão de contato. Pedido de proposta por link no canal local e aceite explícito para produção de site.
- SQLite 20 e publicação experimental em subdomínio Netlify com verificação do conteúdo antes do pagamento. Validação externa pendente.

## v12 · 0.2.0a3 · 13/12/2026

- Atalho de WhatsApp local no escritório e aba em Conversas com QR, histórico paginado, limite, pausa e transferência ao operador.
- Conector Node opcional com LocalAuth, comunicação privada por loopback e nova autorização imediatamente antes do envio.
- SQLite 19 com migração aditiva, reserva diária, intervalo persistente, bloqueio por recusa e registro de envios sem confirmação.
- Testes com cliente fictício e integração local entre processos. Nenhuma validação real de conta, entrega ou executável Windows. Alertas no relatório histórico da v12 (pacote local).

## v11 · 0.2.0a2 · 13/12/2026

### Implementado

- Sete destinos e subabas, histórico de navegação, escritório isométrico grafite e âmbar, Kanban, pausa persistente e triagem com nota e evidência.
- Assistente do WhatsApp com verificação da conexão salva, descoberta de números, diagnóstico local ou com Gemini e inscrição opcional por túnel confirmado.
- Fila individual com rascunho, atalhos, registro explícito, teto diário e vínculo de atendimento. A simulação de conversa fica atrás de uma opção separada.
- Testes locais, roteiro de navegador, inventário e fluxo de integração contínua.

### Removido ou consolidado

- Segundo menu OfficeNav, rótulos de navegação paralelos, formulário duplicado de busca no escritório, abertura de lote em várias abas e botões repetidos de alteração de etapa.
- Pular deixou de arquivar, a barra de salvamento deixou de cobrir campos e as três tabelas com DDL repetido usam a definição principal.
- Permanecem como recursos secundários a pesquisa avançada, a conferência de evidências, a configuração manual e a GUI histórica. O README anterior foi preservado como referência.

## Operação da agência · v10 · 13/12/2026

- Clientes e projetos, oferta versionada, evidências de conversa e aprovação de briefing.
- Calendário semanal e cotas de pesquisa compartilhadas por dia UTC.
- Perguntas contextuais opcionais, transferência para o operador e orientação de conexão por sessão.
- Proposta assistida, gerador estático e pacote de entrega com integridade conferida.
- Controle de mensalidades, despesas e franquia de manutenção. Pagamento e publicação manuais.
- Migração local para SQLite 18. Preserve o backup do esquema anterior.

## Renovação da interface · 13/12/2026

- Tema grafite, navegação por área, controles compactos e filtros de pipeline alinhados.
- Alternância persistente entre sala isométrica e lista da equipe.
- Busca de telas pelo nome ou grupo com Ctrl+K, setas, Enter e Esc.
- Ajustes na pesquisa, revisão, WhatsApp, Autopilot, resultados e configurações. Mantidas as operações da versão anterior.

## Escritório isométrico · 13/12/2026

- Escritório como tela inicial e CRM completo em Modo manual.
- Cinco estações interativas com fichas, controles de movimento e visualização ampliada.
- Criação de missão, indicadores, decisões por missão, atividade recente e atalhos de configuração.
- Leitura local do estado de execução sem nova migração de dados ou mudança nas permissões de envio.

## Central de agentes · 13/12/2026

- Novo ponto de entrada com missão por comando estruturado ou formulário. Busca manual preservada.
- Coordenador local com campanhas únicas ou diárias, limite de buscas por ciclo, histórico, pausa e encerramento.
- Pesquisa, classificação por evidências, sugestão de primeiro contato e acesso ao atendimento existente.
- Produção opcional de rascunho estático após interesse registrado, com revisão humana.
- SQLite 17 com vínculo transacional entre ciclo e pesquisa. Sem alteração nas autorizações do WhatsApp.

## F.10–F.12 — conexão, agente e conversas

- Guia de conexão com botão para a Meta, atalho opcional por navegador e orientação junto aos campos e ao webhook.
- Túnel temporário opcional com cloudflared e servidor isolado para o webhook.
- Verificação automática ao salvar, token de verificação gerado localmente e suporte a endereço fixo externo.
- Gemini opcional com histórico, ações comerciais delimitadas, limite diário e transferência ao operador.
- Central de conversas vinculadas com busca, prévia, filtro de pendências e controle de pausa por lead.

## WhatsApp Business — conexão no Windows

- Adicionados cofre DPAPI, verificação do número na Graph API, gerador do token, montagem da URL de callback, inscrição opcional da conta e indicadores de eventos do webhook.

## Unreleased — F.09 operational clarity and results

- Added a local Results view for recorded discovery, reviews, first contacts, replies, interest, accepted proposals, payments and publications.
- Labeled stage percentages as volume comparisons because the current event model does not track a conversion cohort.
- Added a daily start-here block and clarified that first WhatsApp messages must be sent by the operator and explicitly confirmed in LeadFlow.
- Clarified the bounded response policy and the operator handoff for ambiguous requests, pricing/scope changes, delivery, hosting, contracts and payment.
- Added an informational GitHub release check with package, checksum and release-note links; the app never downloads or installs an update itself.
- Added a copy-safe local support diagnostic with runtime, database and provider setup status plus recovery guidance.
- Updated the README to describe current capabilities, operational limits, build steps and the remaining roadmap.
- Reworked Autopilot around worker state, prospect prioritization and operator-controlled processing; moved the synthetic diagnostic into technical details.
- Refreshed lead review hierarchy, filtered counts and contact-ready cards using common CRM inbox and prospecting-queue patterns.

## Windows x64 refresh — F.04–F.08

- Added guided lead review, contact-channel filters, direct WhatsApp Web launch and a local commercial history.
- Added assisted concept, prototype and website production, versioned previews, and manual Pix and delivery tracking.
- Added the official WhatsApp Cloud API connector for incoming replies, human handoff and approved image templates, with an additive SQLite schema 16 migration.
- The owner confirmed the portable Windows executable is functional. The live WhatsApp connection is pending.

## Unreleased — F.06 site workbench

- Added versioned SiteSpec and a downloadable static draft with reusable landing-page sections.
- Added desktop and mobile projections of imported ZIP versions, with a report on basic HTML and local assets.
- Isolated the projection from JavaScript, external network resources and form actions.
- Added schema 14 with the existing pre-migration backup path.

## Unreleased — F.05 Human Gateway

- Added export packages for simulated concept and site production, using the saved briefing and a built-in production skill.
- Added versioned local artifact import and review. Site preparation requires an approved concept and explicit simulated sale confirmation.
- Added a production section in the lead inspector and pending items in Hoje.
- Added SQLite schema 13, preserving bounded artifacts through the existing database backup path.

## Unreleased — F.04 simulated conversations

- Added persistent per-lead simulated conversations and additive SQLite schema 12.
- Added deterministic Portuguese intent classification and catalog-based drafts. Refusal and opt-out terminate the simulation, and proposals and follow-ups require recorded interest.
- Added a conversation panel in the lead inspector. The simulation runs locally and keeps its own history.

## Unreleased — F.01–F.03 Autopilot preview

- Added schema 11 and commercial assessment snapshots with distinct unknown/absent/confirmed signals, operator evidence and versioned scoring; preserved the research score and lifecycle.
- Connected saved research (including partial results) to a dedicated Autopilot workspace with assessment metrics and simulation draft batches of up to 20 reviewed eligible leads.
- Added an isolated, zero-network diagnostic that creates, runs and reopens a synthetic task in a temporary SQLite database.
- Added qualification, migration and API tests. The project owner confirmed Windows compilation, operation and the isolated simulation; live Gemini is not validated.

- Added schema 10 migration, pre-migration backup, persistent task/event/invocation store and version guards.
- Added a draft-only worker with atomic claims, leases, recovery, cancellation, pause and bounded retries.
- Added deterministic simulation and an opt-in Gemini gateway with structured validation, versioned skill and fixed catalog.
- Added draft controls in the lead inspector and recent task overview in Hoje; no automated contact, payments or publication.
- Linux tests and frontend build validated; no new tagged release or independently verified portable Windows package.

## README e limpeza do repositório

- Restaurada a apresentação original do README com o estado atual do desktop, os comandos de uso e a Fase F.
- Retirados os atalhos BAT antigos e a documentação histórica da árvore ativa. Os arquivos continuam recuperáveis pelo histórico Git.

## Consolidação das Fases A–D

- Atualizado o README e reunido o handoff em `docs/LEADFLOW_PLANO_MESTRE_v4.md`.
- Registrada a confirmação do executável no Windows do proprietário e a decisão de dispensar o piloto comercial E antes da Fase F.
- Removidas as cópias geradas da configuração Vite. Mantidos a configuração TypeScript e os lockfiles.
- Adicionada publicação opcional do ZIP portátil e do SHA-256 como pré-release do GitHub.

## Unreleased — Fase D

- Added portable Windows x64 packaging with an isolated build environment and a manually triggered Windows workflow.
- Added a frozen executable check for startup, local assets, credential storage, data preservation and backup restoration.
- Separated packaged resources from writable user state and made optional browser-audit availability visible in the search form.

## Unreleased — Fase C

- Added a local onboarding and diagnostics panel with provider connectivity tests and per-run limits.
- Added Windows DPAPI credential storage and preserved support for existing environment configuration.
- Added online SQLite backups, startup migration and restore, and recovery when the selected database is unavailable.
- Restricted integrated API browser requests to the app origin and added duplicate-instance detection and graceful shutdown.

## Unreleased — Raw Discovery

- added explicit **Raw Discovery / Leads brutos** search mode;
- bypasses profile/final commercial filters;
- skips investigation and expensive website/browser/visual audits in raw mode;
- keeps sanitization, deduplication and existing-lead exclusion;
- added UI explanation and regression coverage.

## Unreleased — sales interaction history

- Added persistent `lead_interactions` history in SQLite.
- Added interaction timeline in the lead inspector.
- Added quick commercial outcomes: contact sent, responded, proposal sent and no interest.
- Interaction outcome can advance lifecycle stage while preserving the full lead record.
- Added API endpoints to list and create lead interactions.
- Database schema advanced to v7.
- Automated suite: **208 tests passing**.


## 0.2.0a1 — Sales Pipeline

- Added persistent sales lifecycle stages: awaiting response, responded, proposal sent, negotiating, won, and lost.
- Added Pipeline view for visualizing active commercial stages.
- Added lifecycle stage selector in the lead inspector.
- Contact queue automatically leaves the active queue once a lead reaches a post-contact sales stage.

## Unreleased — batch contact workflow

- Added multi-select in the lead results table.
- Added batch queue action for selected leads.
- Added batch contact opening for selected leads with WhatsApp URLs prefilled; sending remains manual.
- Added selection state and batch feedback to the React workspace.
## Phase 8.4.4 — Investigator Fast Path

- Batched bounded investigation evidence per lead so up to two search queries require one Gemini extraction call instead of one generation per query.
- Existing phone/e-mail/social contact now satisfies the contact-search need; Investigator no longer spends a query just to collect a second contact channel.
- Added quota-first early stop: once enough leads satisfy the final deterministic profile, the fixed investigation cap is not exhausted unnecessarily.
- Re-score immediately after investigation before choosing audit candidates.
- Filtered quota runs audit websites only after the business/site identity is `MATCHED` or `PROBABLE_MATCH`, avoiding wasted audits on unverified associations.
- Added `investigation_extractions` telemetry to reports, CLI and benchmark metrics.
- Local replay now estimates current investigation query/extraction cost from a captured `post_discovery` fixture.
- Status-less DNS/network `HTTPError`s are now treated as transient so provider circuit breakers can fail fast during outages.
- Latest real smoke snapshot estimates **9 searches / 5 batched investigation extractions** for the five selected candidates, compared with **9 legacy per-query extractions**.
- Automated suite: **199 tests passing**.


## Phase 8.4.4 — Fast Validation Loop

- Added replay snapshots at `post_discovery`, `post_investigation` and `post_audits`.
- Captures bounded investigation/website/browser/visual selection for diagnostics.
- Added deterministic local replay for scoring, filters, ranking and current investigation ordering with **0 provider calls / 0 LLM calls**.
- Added `--smoke` 3-lead validation mode; smoke runs cannot count toward the official quality gate.
- Added `run-phase844-smoke.bat` and `run-phase844-replay.bat`.
- Benchmark runs now export `replay_snapshot.json` beside `run.json`.
- Added regression coverage for replay serialization, selection priority and deterministic finalization.
- Automated suite: **191 tests passing**.

## Phase 8.4.4 — Benchmark stabilization patch 2

- Fixed investigation priority: candidates that already satisfy cheap contact-stage qualification are now investigated before candidates that would fail the final profile anyway.
- Fixed the same priority ordering for website/browser/visual audit candidate selection.
- Added aggregate final-filter rejection reasons to research reports and benchmark summaries so partial fulfillment can be diagnosed without guessing.
- Added regression coverage for the investigation-order bug found by the second real Marcenaria/Praia Grande benchmark.

## Unreleased

### Phase 8.4.4 — Real-World Quality Validation

- Added the dependency-free benchmark harness under `benchmarks/` and `scripts/run_benchmark.py`.
- Added the five official multi-segment benchmark cases and manual `review.csv` workflow.
- Added automatic fulfillment/discovery/usage metrics without auto-labeling real-world truth.
- Added manual quality summarization for precision, identity, phone, website attribution, duplicate/false-merge and contact usefulness.
- Benchmark result artifacts are local-only by default to avoid committing business contact data.
- Added benchmark validity guards so provider/network outages cannot be mistaken for product-quality regressions.
- Added `canonical_name_correct` review coverage to detect SEO/page titles returned as business names.
- Added `run-phase844-benchmark.bat` as a quota-aware Windows launcher for the first official benchmark case.
- Reviewed the first real `marcenaria — Praia Grande/SP — 10` diagnostic run: 10/10 fulfillment, 100% relevance, 90% identity precision, 100% phone plausibility, 0% duplicate rate and 70% overall row PASS rate.
- Fixed a false-opportunity defect where DNS/timeout/inconclusive website audits could be promoted to `REBUILD`; these now become `REVIEW_NEEDED` until a valid HTTP audit exists.
- Split operational hostname-resolution failure from SSRF/private-network blocking (`WebsiteResolutionError` vs `UnsafeWebsiteUrl`) and reduced confidence of inconclusive audit evidence.
- Added final-output website-audit validity metrics so a run with 2/2 inconclusive final website audits is rejected even if aggregate audit failures remain below 50%.
- Made discovery prequalification stage-aware: contact constraints still apply during discovery, while website/opportunity/readiness/audit filters wait for post-processing. Deferred filters use conservative overfetch so quota fulfillment is preserved.
- Expanded the regression suite to **185 passing tests**.


## Phase 8.2 — Local Application API

- Added a frontend-agnostic FastAPI local application layer bound to `127.0.0.1` by the CLI.
- Added asynchronous research runs with run IDs, status polling, result retrieval and real cancellation via the existing `RunController`.
- Added API catalogs for segments, profiles and provider capabilities.
- Added a shared `search_service` application layer so the proof-of-concept GUI and future frontend use the same research execution path.
- Extracted provider construction from the CLI into a reusable agent factory.
- Extracted contact routing/message preparation from Tkinter into a frontend-independent service module.
- Added local Host/Origin safeguards for the browser-facing API boundary.
- Added optional `api` dependencies instead of forcing FastAPI/Uvicorn onto CLI-only users.
- Added deterministic API and application-layer tests.
- No permanent frontend framework is selected in this phase; the UI stack will be chosen from the target visual/interaction references.

## Phase 8.1 — Contact Workspace v0

- Added one-click contact preparation to the functional GUI.
- WhatsApp click-to-chat links include an editable pre-filled message; the user still reviews and sends manually.
- Instagram is preferred over an unverified fixed-line phone when an Instagram profile is available.
- Brazilian mobile numbers are treated as WhatsApp candidates, not as verified WhatsApp accounts.
- Explicit `wa.me` / WhatsApp links have the highest contact-channel confidence.
- Facebook is intentionally excluded from the quick-contact route for now.
- Instagram contact opens the profile and copies the approved message to the clipboard.
- Added opportunity-aware default outreach drafts for new-site and redesign/rebuild/optimization leads.
- Added deterministic tests for channel resolution, phone normalization and WhatsApp message URLs.


## [Unreleased] — Phase 5 Opportunity Intelligence

- Replaces the old "no website = best lead" heuristic with an explainable opportunity engine.
- Adds opportunity types: `new_site`, `rebuild`, `redesign`, `optimization`, `review_needed`.
- Separates service need, contactability, activity, website health and evidence confidence.
- Adds an actionability gate: unverified identity/site associations cannot outrank verified commercial opportunities.
- Treats a 100/100 technical website audit as a healthy technical baseline, not proof of good visual design or positioning.
- Persists opportunity type/actionability/service fit to SQLite and exports the components to CSV/JSON.
# Changelog

## Unreleased — 0.1.4-dev

- Added explicit business identity states (`UNVERIFIED`, `MATCHED`, `PROBABLE_MATCH`, `AMBIGUOUS`, `MISMATCH`).
- Added conservative entity-resolution rules for phone, domain, name and locality.
- Added rejected-candidate memory so known-wrong website candidates are not repeatedly investigated.
- Website enrichment no longer assigns a domain from name similarity alone.
- Added SQLite migration fields for identity status/confidence.
- Added regression tests for same-name businesses in different cities/states.
- Added bounded `LeadInvestigator` service for per-lead contact/site/address research.
- Added `--investigate`, `--investigation-limit` and `--investigation-budget` CLI controls so extra provider cost is explicit.
- Added Gemini investigation extraction that preserves observed locality, including conflicting same-name businesses.
- Added conservative field merging: ambiguous candidates are not attached to leads.
- Added website `NOT_FOUND` transition only after dedicated bounded investigation with corroborated business identity.
- Added basic Brazilian phone-structure validation and replacement of obvious truncated numbers when stronger evidence exists.
- Added investigation metrics to reports (`investigated_leads`, `investigation_searches`).
- Added persistent SQLite web-search cache with TTL, refresh and disable controls.
- Added cache metrics so each run reports searches saved versus real provider calls.
- Added conservative persistent lead memory for verified fields and rejected candidates.
- Lead memory requires a durable identity anchor; same-name/same-city alone never hydrates data.
- Recent website `NOT_FOUND` evidence can be reused for 30 days; stale absence evidence returns to `UNKNOWN`.
- Rejected candidate memory expires after 180 days instead of becoming permanent truth.
- Investigator no longer spends contact searches solely because public email is missing.
- Resolved website state (`PRESENT` or recent `NOT_FOUND`) can now stop redundant investigation work.

## 0.1.3

- Added Tavily as the recommended BYOK discovery provider.
- Tavily key validation now uses `/usage`, avoiding a paid/search-credit validation query.
- Added web-evidence discovery mode to `LeadResearchAgent`.
- Added Gemini evidence-based lead extraction.
- A single Tavily result may now yield multiple explicitly named businesses.
- Directory/list pages are no longer incorrectly treated as one company in no-AI fallback mode.
- Tavily + Gemini is now preferred automatically when both keys are configured.
- Tavily can also perform optional per-lead web enrichment.
- Search output now says `Resultados-fonte vistos`, because Tavily results are evidence pages rather than local-business records.
- Outscraper and Brave remain optional adapters, but are no longer the recommended setup.

## 0.1.2

- Removed Gemini Google Maps/Search grounding from the core discovery path.
- Gemini became a planner/reasoning provider only.
- Default model changed to `gemini-3.1-flash-lite`.
- Added Outscraper and retained Brave as independent search providers.

## 0.1.1

- Gemini-first grounding experiment; retired as the default path after API-tier quota testing.

### v0.1.4-dev Phase 3.2 — Resilience & Quality Guardrails
- Gemini generation now retries transient 429/5xx failures with exponential backoff and jitter.
- HTTP errors expose structured status codes so retry policy is explicit instead of string-parsed.
- Deterministic fallback no longer promotes Instagram/TikTok/etc. posts or reels as businesses.
- Added a conservative lead quality gate to reject platform labels, marketing-copy titles, truncated titles, and directory pages masquerading as companies.
- Invalid Brazilian phone shapes are removed before dedupe/storage and again after memory hydration.
- Basic planner fallback now uses useful woodworking synonyms for `marcenaria` instead of low-value `empresa/profissional` suffixes.
- Research reports expose rejected-candidate and invalid-field counters.

## v0.1.4-dev — Phase 4: Website Verification & Audit Engine

- Added opt-in, local website auditing with `--audit-websites`.
- Audit does not consume Tavily/Gemini credits; it performs a bounded HTTP GET against the known website.
- Added SSRF-oriented safety guardrails: only public HTTP/HTTPS targets are allowed and every redirect is revalidated.
- Added objective static signals: HTTP status, HTTPS, redirect count, response time, title, meta description, viewport, forms and contact links (WhatsApp/tel/mailto).
- Added a conservative 0–100 technical readiness score; it is stored separately and does not yet change the commercial opportunity score.
- Added audit persistence in lead payloads and SQLite query columns, with 7-day memory reuse by default.
- Added `--audit-limit`, `--audit-timeout`, `--audit-ttl-days` and `--refresh-audits`.
- Added CSV/JSON audit fields and terminal summaries.
- Added unit coverage for public/private URL validation, unreachable sites, safety blocking, signal extraction and memory reuse.

## v0.1.4-dev — Phase 6A: Browser & UX Intelligence

- Added an optional Playwright/Chromium browser audit for websites already associated with leads.
- Keeps browser UX separate from static technical health and future visual/aesthetic scoring.
- Measures mobile horizontal overflow, visible above-the-fold contact CTAs, navigation links, console errors and page errors.
- Captures desktop and mobile full-page screenshots for later human/AI visual review.
- Reuses browser audits from lead memory for 7 days by default and persists `browser_ux_score` in SQLite/JSON/CSV.
- Adds SSRF-oriented request routing so browser requests to localhost/private/non-public addresses are aborted.
- Browser UX can upgrade a technically healthy website into `REDESIGN` or `OPTIMIZATION` when objective mobile/conversion friction is detected.
- Playwright remains an optional dependency; normal discovery/investigation/HTTP audit still works without it.

## 0.1.4-dev — Phase 6B Visual Intelligence

- Added optional Gemini multimodal visual review over desktop/mobile browser screenshots.
- Added separate visual quality dimensions: overall, desktop, mobile, modernity, hierarchy, brand coherence, readability and conversion clarity.
- Added explicit visual-confidence gating; low-confidence AI review cannot drive opportunity scoring.
- Added persistent visual-audit memory (14-day default) and SQLite/CSV/JSON fields.
- Opportunity Intelligence can now identify redesign opportunities even when technical/browser checks are healthy.
- Visual analysis never changes business identity or technical audit facts.

## v0.1.4-dev — Phase 7: Search Profiles & Filters

- Added curated segment presets while preserving unrestricted free-text segment search.
- Added reusable search profiles (`balanced`, `website-sales`, `new-site`, `redesign`, `visual-redesign`, `ready-only`, `instagram-first`, `phone-first`).
- Added post-qualification filters for website state, Instagram, phone, email, readiness, opportunity type and audit thresholds.
- Added a bounded candidate-pool multiplier so filtered searches can inspect more candidates without silently becoming unbounded.
- Added `segments` and `profiles` CLI discovery commands.

## v0.1.4-dev — Phase 7.1: Runtime Safety & Provider Foundation

- Normal interactive/CLI research is now capped at 100 requested leads; larger volumes are reserved for a future resumable Bulk Research mode.
- Added a per-run hard `RunBudget` for real search calls, AI operations, HTTP audits, browser audits and visual audits.
- Added explicit run statuses and partial completion when a safety budget is exhausted instead of treating quota exhaustion as a crash.
- Added cancellation hooks so the future frontend can stop a running job between bounded operations.
- Added per-run provider usage counters to research reports and CLI output.
- Added per-provider transient-failure circuit breakers; repeated 408/429/5xx/timeouts stop further calls to an unhealthy provider during that run.
- Search-call accounting sits inside the persistent cache, so cache hits do not consume the external-search budget.
- Added provider capability metadata and a `providers` CLI command, keeping free/paid account choices separate from core business logic.
- Hardened Python packaging: explicit `leadflow_agent*` package discovery prevents runtime `data/`/`output/` folders from being mistaken for packages.
- Updated project license metadata to the current SPDX-string form.

## v0.1.4-dev — Phase 7.2: Core Hardening & Security Boundaries

- Added versioned frontend research contract (`contracts.py`).
- Added credential/token redaction and conservative user-input normalization.
- Centralized safe generated-artifact paths for exports and browser screenshots.
- Added stable public error taxonomy for provider/auth/rate-limit/runtime failures.
- Hardened Gemini web/screenshot prompts against instructions embedded in untrusted content.
- Added SQLite schema versioning and persisted run status/stop reason/usage counters.
- Added `docs/SECURITY.md` and `docs/FRONTEND_CONTRACT.md`.
- Added regression tests for security boundaries, frontend contract and legacy database migration.

## Phase 8.4.4 — Fast Capture Loop

- added `--capture-only` to the benchmark harness;
- added `run-phase844-capture.bat`;
- capture-only performs at most two discovery search calls;
- Gemini, Lead Investigator and all website/browser/visual audits are disabled;
- capture-only uses deterministic provider extraction and saves a replay snapshot;
- added `benchmarks/captures/` as a non-committed fixture workspace;
- clarified that smoke mode is now an integration test, not the normal debug loop.

## 0.2.0a1 — Sales workflow & AI workspace (14/09/2026)
- added persistent app settings for default contact message and AI prompt templates;
- added selectable AI destinations for text, image generation and site prototyping;
- changed the visual AI action to explicitly request generated images/concepts rather than prose-only ideation;
- added prototype-site prompt for external AI builders;
- expanded run diagnostics in the frontend for partial fulfillment and filter rejection causes;
- SQLite schema bumped to v5 for persistent app settings.

## UI polish — Configurações
- Reorganizada a tela de Configurações em um workspace de prompts.
- Variáveis com descrição breve e cópia com um clique.
- Seleção de IA visualmente separada por função.
- Barra de salvamento persistente e restauração por seção.

## 14.6 — Triagem no escritório

Novas buscas com fila automática selecionam a investigação quando o Gemini está configurado. Confira a opção antes de iniciar. O comando rápido preserva o filtro de site ausente. Sem confirmação pendente, Primeiro contato mostra a última triagem concluída e o estado do QR. As contagens são históricas. Missões anteriores mantêm as opções originais. Nenhum envio é liberado por essa alteração.

## 14.7 — Primeiro contato

O escritório conta candidatos de buscas ativas. O cartão Comercial separa o estado da Meta do conector local. O aviso de primeiro contato mostra a base e o acesso ao QR quando não há empresa pendente. O formulário pede confirmação antes de iniciar uma busca com fila automática sem investigação por IA. Este pacote usa a base da edição Limpo 14.6 e preserva os dados existentes.

## 14.8 — Reparo de abertura de conversa

Preserva o vínculo QR quando também há credenciais Meta. O botão manual permite conferir conversa local sem duplicação; só prepara abordagem manual após cancelamento definitivo e transferência humana. Exibe estado atual do último primeiro contato e motivo de triagem no escritório.

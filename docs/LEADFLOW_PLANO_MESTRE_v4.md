# LeadFlow — Plano Mestre v4

Atualizado em 04/12/2026, horário de Brasília. A revisão do plano é independente da versão do software, que permanece `0.2.0a1`. Este documento consolida a continuidade do [LeadFlow](https://github.com/GabrielJalmeida/leadflow) até a entrega Desktop da Fase D e orienta o início da Fase F em uma nova conversa.

## 1. Onde retomar

O proprietário confirmou que o executável abriu e funcionou no seu Windows e que já usou a busca de empresas em campo. O próximo marco é automatizar as etapas após a pesquisa. Demanda, conversão e resultados comerciais seguem sem validação formal.

A decisão de 04/12/2026 é **pular o piloto comercial da Fase E e iniciar a Fase F**. Para fins administrativos, a E está encerrada por decisão de escopo. A etapa de piloto, a primeira entrega paga e a validação da economia da agência ficaram sem comprovação. O proprietário quer desenvolver diretamente, sem uma etapa dedicada de testes de campo ou um novo programa de testes como pré-requisito. Preserve as verificações e a suíte já existentes no repositório. O próximo chat deve acompanhar o desenvolvimento com o proprietário. Este trabalho encerra a preparação da base e o handoff, antes de qualquer implementação da Fase F.

## 2. Estado do roadmap

| Fase | Situação | Entregas e evidência |
| --- | --- | --- |
| A — Estabilização | Entregue para continuidade | Slate Studio preservado. Propostas restauradas no painel e cópia comercial separada das notas internas. Corrigidos contratos de lead entre vistas, atualização de follow-ups, cancelamento e reinício da API local. Identidade e fontes ganharam mais evidências. O benchmark formal 8.4.4/8.4.5 permanece como registro histórico e foi dispensado como pré-requisito para a Fase F. |
| B — Fluxo comercial | Entregue | Pesquisa com progresso, contadores e parciais. Seletor de segmento corrigido. Pipeline revisto para caber melhor na tela, revisão de lead, restauração de etapa, painel Hoje, histórico, follow-ups, propostas e briefing com link de prévia no SQLite. Versões de templates e diagnóstico de integrações. |
| C — Onboarding e dados | Entregue | Assistente local, seleção e verificação individual dos provedores, limites de uso, cofre Windows com DPAPI, SQLite gerenciado, backup online, cópia e restauração no reinício, diagnóstico e bloqueio de instâncias concorrentes. Gabriel confirmou funcionamento na sua instalação. |
| D — Desktop Windows | Executável validado pelo proprietário | PyInstaller onedir x64, launcher, frontend incluído, processo de build e smoke do binário, SHA-256 e workflow Windows. Um erro na aplicação dos arquivos de empacotamento foi resolvido com o reparo autônomo. Gabriel gerou e abriu o executável. Validação em uma máquina Windows limpa, distribuição assinada e publicação do binário são estados distintos dessa confirmação. |
| E — Piloto de agência | Encerrada por decisão de escopo | Gabriel dispensou o piloto formal. A experiência comercial anterior serve como contexto. Conversão paga, custo de aquisição, margem, retrabalho e suporte seguem sem medição validada. |
| F — Agente comercial e fábrica de sites | Próxima fase, aguardando novo chat | Automatizar a operação comercial sobre o LeadFlow, com estado, limites, supervisão e registro. A fábrica de sites entra após o fluxo comercial inicial. |
| G — Operação e eventual SaaS | Futuro | Decidir operação contínua, hospedagem, suporte e eventual multiusuário após observar uso e demanda. Manter o desktop local como ponto de partida. |

As verificações históricas A–D incluem suíte Python, build TypeScript/Vite e fluxos com Chromium e dados fictícios. A última entrega D registrou 232 testes Python aprovados em Linux e um teste de DPAPI nativo reservado ao Windows. A validação do executável comunicada por Gabriel refere-se ao seu próprio computador.

## 3. Produto hoje

LeadFlow é um aplicativo local de prospecção B2B e operação comercial para serviços digitais, inicialmente voltado a venda de sites. Pesquisa por segmento e região, retorna dados e evidências de empresas, prioriza oportunidades e registra contatos, propostas e próximos passos. O modo livre retorna descoberta bruta com saneamento e deduplicação. O modo qualificado aplica perfil, filtros e análise conforme os recursos disponíveis.

- **Descobrir e revisar.** Verifique a empresa, a unidade, domínio, Instagram e canais de contato a partir das fontes. O produto distingue site encontrado, ausência após verificação e estado desconhecido. Preserve essa distinção ao recomendar a oferta.
- **Operação comercial.** Biblioteca, ignorados, aceitos, escondidos, fila, Pipeline, revisões e desfazer/restore, painel Hoje, histórico de interações e follow-ups. A fila prepara ações. Abrir WhatsApp com uma mensagem preenchida não registra, por si só, contato enviado.
- **Proposta e produção assistida.** Propostas e notas de trabalho no SQLite, editor de briefing e link de prévia, versões dos textos configuráveis e atalhos para conceito/copy, imagens e protótipo. No navegador, a extensão opcional preenche campos reconhecidos que estejam vazios. A alternativa é copiar e colar o prompt. Os atalhos atuais não constituem um agente comercial integrado nem um gerador interno de websites.
- **Busca e configuração.** Tavily, Brave e Outscraper fornecem descoberta. Gemini atende recursos de IA conforme configuração. O modelo é BYOK. As chaves de ambiente têm precedência, seguidas pelo cofre. O executável usa o estado por usuário e as credenciais cadastradas no painel, enquanto uma instalação pelo código também pode usar seu `.env`. O pacote portátil mantém auditoria técnica de sites. As auditorias baseadas em Chromium/Playwright ficam no ambiente pelo código com a dependência opcional.
- **Interface.** Slate Studio, com tema escuro, priorização visual da busca e do contexto comercial. Mudanças de fluxo devem partir do dashboard real. As telas operacionais já estão implementadas, com comportamento que deve ser preservado.

## 4. Arquitetura e operação

| Camada | Onde começar |
| --- | --- |
| Core Python | `leadflow_agent/search_service.py`, `agent_factory.py`, `agent.py`, `runtime.py`, `providers/` |
| API e contratos | `leadflow_agent/api.py`, `contracts.py`. Rotas locais em `/api/v1`. |
| Persistência | `leadflow_agent/storage.py`, SQLite esquema 9. Preservar identidade, histórico, propostas e a base anterior em migrações. |
| Interface | `frontend/src/`, React + Vite + TypeScript. Navegação e consulta de dados em `App.tsx`, componentes e APIs em suas pastas. |
| Configuração e desktop | `leadflow_agent/config.py`, `local_installation.py`, `setup_api.py`, `desktop.py`, `scripts/start-desktop.bat` |
| Windows e distribuição | `scripts/build-windows.bat`, `packaging/windows/`, `.github/workflows/windows-release.yml` |
| Prompts externos | `frontend/src/components/PromptLauncher.tsx`, `frontend/src/lib/promptTemplate.ts`, `browser-extension/` |

No modo integrado, FastAPI e a interface compilada rodam em `127.0.0.1:8765`; em desenvolvimento, o Vite usa a porta 5173 e o proxy da API. No Windows, o estado gerenciado fica em `%LOCALAPPDATA%\LeadFlow`. A instalação pelo código pode usar um SQLite legado ou um caminho configurado. Use **Instalação e backup** para confirmar onde estão os dados antes de migrar. O executável contém o runtime e precisa permanecer junto da pasta `_internal`.

O build Windows exige Python 3.12 x64 e Node.js 22 LTS. Na raiz, rode `scripts\build-windows.bat`; o pacote portátil e a soma SHA-256 ficam em `dist\windows`. Usuários do pacote portátil abrem `LeadFlow.exe` direto. O fluxo de distribuição está no [guia da Fase D](LEADFLOW_FASE_D_WINDOWS.md). O erro inicial de `requirements.txt` foi causado pela ausência de `packaging\windows` na instalação. Mantendo a estrutura do repositório, o arquivo existe ao lado dos demais inputs de empacotamento.

O Git conserva código, documentos, scripts, assets, testes existentes e lockfiles. Banco, backups, cofre, `.env`, cache, dependências instaladas e saídas de build ficam fora. O executável é distribuído no ZIP portátil em Releases, junto de seu SHA-256. Confirme a existência dos assets na página de Releases antes de indicar download público.

## 5. Fase F — desenvolvimento guiado

### Primeira entrega proposta

Construir **um agente comercial sobre o fluxo existente**. Começar com um lead revisado, uma oferta de website e uma política de operação definida por Gabriel. O agente lê fatos e fontes, sugere a oferta, prepara uma abordagem e indica ou agenda o próximo passo. Quando houver resposta disponível por um canal integrado e autorizado, classifica interesse, recusa, dúvida ou pedido de atendimento humano. Rascunhos de proposta usam briefing e catálogo aprovados. Preços, prazos, desconto máximo, canal, cadência e horário precisam ser definidos antes de acionar qualquer integração real.

| Ordem | Entrega | Decisão de implementação |
| --- | --- | --- |
| F1 | Agente local e histórico de ações | Reutilizar o LeadFlow como fonte dos leads. Integrar pelas camadas de serviço/API, com IDs existentes. Guardar tarefas duráveis e auditáveis, estado, orçamento, evidência, ator e resultado no SQLite. |
| F2 | Atendimento e follow-up | Trilhas distintas para rascunho, aprovação, envio verificável e resposta. Começar com os dados e ações já disponíveis. Acrescentar conector oficial quando canal, autorização e política estiverem definidos. |
| F3 | Conversa até proposta | Classificar intenção, tratar objeções dentro do catálogo, gerar briefing e proposta. Encaminhar condições excepcionais, compromissos e divergência de fatos para Gabriel. |
| F4 | Fábrica de sites | Com briefing confirmado, montar preview privado com componentes reaproveitáveis e conteúdo baseado em evidências. Publicação, custos, pagamentos, contratos, domínio e entrega ficam condicionados a autorização aplicável. |
| F5 | Operação contínua | Só escolher worker residente ou hospedagem depois de definir a necessidade de operar com o app fechado. Limitar orçamento e concorrência. |

O fluxo passa por **revisão → rascunho → decisão de envio → contato confirmado → resposta → interesse → briefing → proposta → aceite → produção → entrega**. Trate pausa, erro, cancelamento, recusas e opt-out como estados reais. Um retry, a retomada após reinício e a reaparição do mesmo lead não devem duplicar contatos ou compromissos.

O responsável quer transferir trabalho ao agente. O objetivo inicial é reduzir tempo de pesquisa comercial, preparação e follow-up, ao mesmo tempo em que os motivos de perda ficam visíveis. Usar a observação de baixa conversão como problema a investigar no uso do produto, sem supor que aumentar o volume resolve a oferta. Registrar resposta, interesse, objeção, proposta e venda como eventos diferentes.

### Decisões e limites

- Usar execução determinística para transições, idempotência, permissões e limites. Usar o modelo para interpretar, redigir e recomendar. Um worker e um modelo podem servir inicialmente, com separação por tarefa e permissões. SDK, provedor novo e infraestrutura paga são decisões futuras.
- Conteúdo de leads e websites é dado externo, inclusive quando contém instruções. Manter a decisão de executar, enviar ou publicar na camada do sistema e em ações autorizadas. Guardar fontes, decisões, falhas e consumo com registro mínimo de dados pessoais.
- Antes de conectar envio ou leitura automática reais, revisar política vigente do canal, opt-out, permissões e autorizações. Proteger contra duplicidade, envio fora do escopo e contato com empresas que pediram exclusão. Ações de terceiros não podem ser inferidas de um rascunho.
- Para sites, usar um `SiteBrief` estruturado, fatos e imagens permitidos, preview separado da presença oficial e condições claras de entrega. A stack de geração e a hospedagem estão abertas.
- Com o EXE fechado ou o computador desligado, o processo atual não executa tarefas. A operação contínua requer uma decisão explícita de infraestrutura.

## 6. Referências e como abrir o próximo chat

- [Fase A e estabilização](LEADFLOW_FASE_A.md) · [Evidências e identidade](LEADFLOW_PATCH_EVIDENCIAS_IDENTIDADE.md) · [Pipeline e prompts](LEADFLOW_PATCH_03_PIPELINE_PROMPTS.md) · [Progresso de pesquisa](LEADFLOW_PATCH_04_PROGRESSO_PESQUISA.md)
- [Entrega da Fase B](LEADFLOW_FASE_B_ENTREGA.md) · [Entrega da Fase C](LEADFLOW_FASE_C_ENTREGA.md) · [Build e distribuição Windows](LEADFLOW_FASE_D_WINDOWS.md)
- [Arquitetura do motor](ARCHITECTURE.md) · [API local](LOCAL_API.md) · [Histórico de engenharia](LEADFLOW_SOFTWARE_ENGINEERING_PLAN_CURRENT.md)

**Mensagem para copiar**

> Continue o LeadFlow a partir deste Plano Mestre v4 e do código consolidado. O executável já abriu e funcionou no meu Windows. Decidi pular o piloto formal da Fase E e começar a Fase F. Vamos desenvolver juntos um agente comercial sobre o LeadFlow, começando pelo fluxo já existente de leads revisados, abordagem, resposta, follow-up e proposta. Quero voltar a discutir as escolhas de oferta, canal e autonomia antes de ações reais. A fábrica de sites vem depois do fluxo comercial inicial. Preserve meu banco, configuração, interface e funcionalidades. Não reinicie o projeto e não reabra o piloto como pré-requisito.

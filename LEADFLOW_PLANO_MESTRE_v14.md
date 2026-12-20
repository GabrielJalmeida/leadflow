## v14.4 · Confirmação de primeiro contato

1. No desktop, conecte **Conversas → WhatsApp local · QR**, retome a fila e use a mesma conta no WhatsApp Web do navegador padrão. O conector local é experimental e pode sofrer restrições. Mantenha o LeadFlow aberto.
2. Inicie uma missão com triagem e fila automáticas. Para novos candidatos qualificados sem autorização registrada, a janela exibe empresa, números e saudação. A mensagem específica da fila prevalece sobre a de Configurações. Personalize com `{{name}}` e `{{city}}`.
3. Confirme apenas quando reconhecer a empresa e já tiver autorização prévia para o contato. **Sim, autorizou · Enviar** registra essa confirmação e libera uma mensagem na fila. O navegador abre a conversa sem texto duplicado. O conector QR executa o envio pelo número exibido, respeitando horário, intervalo, limite diário e pausas. O aviso de fila não comprova entrega. Consulte o histórico antes de reenviar.
4. **Depois** ou Escape adia a decisão. **Conferir empresa** retorna à prévia. **Não · Pular** mantém o lead disponível na fila manual sem disparar a mensagem. **Pausar confirmações** interrompe as janelas. Para interromper envios pendentes, pause a fila local.
5. Sem QR ativo há a opção manual. Rascunhos manuais já abertos continuam manuais para evitar duplicidade. Pedidos recebidos pelo link e autorizações importadas antes da triagem mantêm a automação previamente configurada, sem pedir uma segunda confirmação. Para conferir cada novo candidato individualmente, não importe autorizações em lote.
6. O agente acompanha as respostas e pode preparar a prévia. Após aceite explícito do preço e da criação, a faixa de fechamento permite assumir a conversa. Solicitações de atendente e conteúdo não textual também podem pedir intervenção antes do aceite.

![Janela com empresa fictícia](docs/confirmacao-whatsapp.png)

## Histórico das versões anteriores

As instruções acima substituem a abertura automática sem confirmação da v14.2.

## v14.3 · Primeiro contato pelo conector QR

Em **Conversas → WhatsApp local · QR → Primeiro contato automático**, os pedidos com autorização externa registrada para a conta vinculada usam o envio direto do conector. A mensagem específica da fila tem prioridade sobre a saudação das configurações. Use `{{name}}` e `{{city}}` para personalizar. A proteção contra saudação inicial idêntica, o limite de 4.000 caracteres, os horários e as pausas continuam ativos.

Conecte o QR e registre as autorizações antes de iniciar a missão. Um rascunho já aberto não é reenviado pelo conector. A resposta ao pedido recebido pelo link da oferta mantém o texto comercial próprio. Nos demais casos, o WhatsApp Web abre o rascunho para envio manual. O aplicativo não simula teclas.

# Adendo v14.2 · WhatsApp Web

O desktop padrão inicia a abertura de uma conversa por vez com a interface ativa. O servidor de desenvolvimento e o modo --no-browser ficam de fora. A interface consulta o desktop aproximadamente a cada cinco segundos. O navegador pode reduzir a frequência em segundo plano. O sistema usa o navegador padrão do Windows e a sessão do WhatsApp Web desse perfil. A conexão por QR do LeadFlow é separada.

A missão deve estar ativa e a triagem automática deve ter colocado o lead com número e sem site identificado na fila. A pausa geral e o limite de primeiros contatos continuam valendo. Contatos com autorização importada na conta local têm prioridade no fluxo de envio existente. O rascunho aberto não envia nem simula Enter. O envio manual exige autorização do destinatário. O link contém o telefone e o texto e pode ficar no histórico do navegador.

Para o reconhecimento automático, mantenha o QR conectado à mesma conta e envie o texto original. O conector tenta comparar o número e o resumo SHA-256 do texto por até 24 horas. A detecção registra saída, sem afirmar entrega ou leitura. Se necessário, confirme pelo painel. A confirmação manual registra o texto preparado. Uma edição no aplicativo externo não é importada. O atendimento por QR depende do conector ativo, horários e resposta do cliente. Abertura sem QR não ativa o atendimento local por si só.

SQLite 22 preserva o rascunho pendente e a preferência de abertura. Se fechar a aba ou reiniciar o programa com rascunho pendente, clique em Reabrir. Pular devolve o controle à fila manual sem registrar envio. O alerta de aceite da v14.1 continua disponível.

---

# LeadFlow v14 · Venda assistida até o aceite

14 de dezembro de 2026 · 0.2.0a4 · Histórico da v13 (pacotes anteriores)

A prioridade agora é apresentar um site ao cliente e passar a conversa ao Gabriel assim que o cliente aceitar o preço. O pagamento, a publicação e o domínio ficam fora do novo fluxo. A oferta local é de R$ 99 pela criação de uma página. Não inclui outros serviços ou mensalidade automática.

## Operação

1. Extraia em uma pasta nova. Preserve a base, o cofre e o perfil do Windows. A abertura de uma base anterior cria um backup antes da migração para SQLite 21. O ZIP não carrega dados de clientes nem sessões.
2. Abra Iniciar-LeadFlow.cmd com Python 3.12 e Node.js 22+ instalados. Use Chrome ou Edge. O primeiro uso baixa dependências. Na versão empacotada pelo build do Windows, o instalador do conector fica em _internal/whatsapp-connector.
3. Em Piloto automático, defina segmento, cidade e frequência. Mantenha a fila automática e a busca sem site. A triagem verifica evidências de identidade, WhatsApp e ausência de site. A aplicação precisa permanecer aberta. As pesquisas dependem dos provedores configurados.
4. Em Conversas → WhatsApp local · QR, conecte ou restaure a sessão. Confira se a agência e a fila local estão ativas. O canal é experimental e não oficial, com risco de restrição da conta. A configuração da Meta é independente e não recebe estas mudanças. Não conecte os dois canais à mesma conversa para responder em paralelo.
5. A opção Primeiro contato automático aceita até 500 registros por importação. Cole uma linha por pedido autorizado, no formato `55DDDNÚMERO;referência do pedido`. Não inclua documentos, chaves ou conversas na referência. A correspondência usa o número exato com país, uma única empresa elegível e a conta remetente vinculada. A importação pode acionar envios reais. A referência é declarada pelo operador. O sistema não confirma a autenticidade da fonte. A janela de uso do cadastro é de 30 dias. Use Retirar autorização para interromper o contato antes disso. A alternativa Copiar link para clientes permite que a própria pessoa inicie com a frase da oferta. A simples descoberta de telefone público não inicia o envio.
6. O agente responde no horário local do computador, de segunda a sexta das 9h às 18h e sábado das 9h às 12h. Mantém intervalo de 60 a 180 segundos e limite diário compartilhado para primeiro contato. A fila prioriza respostas. PARE interrompe o contato. ATENDENTE e conteúdo não textual transferem a conversa. Falha de envio com resultado incerto exige conferência.
7. O agente trata preço, escopo, prazo sem promessa, objeções, pagamento e serviços por regras. Em perguntas abertas, se a IA de atendimento estiver habilitada com chave e cota, o Gemini pode escolher uma ação com base nas últimas oito mensagens filtradas. Isso envolve processamento externo. A filtragem de contatos não garante anonimização. O modelo não altera preço nem confirma venda. Sem IA, há respostas locais. Não há orçamento sob medida, negociação de descontos ou interpretação de áudio.
8. O cliente envia até seis itens, por exemplo “Serviços: corte, barba”. O conector renderiza localmente o HTML responsivo e envia uma imagem JPEG com legenda. Para trocar a lista basta repetir “Serviços:” com a nova seleção. O modelo varia entre três paletas. Não inclui criação de fotos, logotipo ou desenvolvimento sob medida. A imagem abaixo foi gerada em teste com empresa fictícia.

Veja o exemplo em [referências de qualidade](docs/REFERENCIAS_QUALIDADE.md).

9. O agente pode fazer um único retorno após quatro horas sem resposta à prévia, dentro de 24 horas da última entrada. Se perder a janela, aguarda nova mensagem. A resposta “Quero fechar por R$ 99” após prévia enviada cria o projeto HTML em Produção e interrompe as respostas. Uma pergunta ou “sim” não basta. Se houver projeto anterior ou dados incompatíveis, a transferência avisa para conferir o material e preserva o que já existe.
10. Na faixa âmbar no topo de qualquer tela, clique em Assumir fechamento ou Ver fechamentos. Confira a empresa, abra o WhatsApp e marque Já assumi. A consulta ocorre a cada cinco segundos com a interface ativa. O título da aba mostra a quantidade pendente. Fechar a janela de detalhes não dispensa o aviso. Os aceites locais registrados neste banco ficam disponíveis mesmo após desconectar o QR. Não há notificação externa com o aplicativo fechado. Isso retira o aviso e mantém o agente parado. O registro de pagamento continua manual. A integração legada com Netlify continua separada para autorizações de publicação anteriores. Não configure hospedagem para este fluxo.

## Validação e continuidade

Leia [o relatório](docs/TESTES.md). Próximos passos incluem testar o conector em Windows com contatos de teste autorizados, revisar as dependências do canal experimental, ampliar personalização do protótipo e acompanhar conversão. Não houve publicação de sites, contato com clientes ou validação das credenciais de Gabriel nesta entrega.

## 14.6 — Triagem no escritório

Novas buscas com fila automática selecionam a investigação quando o Gemini está configurado. Confira a opção antes de iniciar. O comando rápido preserva o filtro de site ausente. Sem confirmação pendente, Primeiro contato mostra a última triagem concluída e o estado do QR. As contagens são históricas. Missões anteriores mantêm as opções originais. Nenhum envio é liberado por essa alteração.

## 14.7 — Primeiro contato

O escritório conta candidatos de buscas ativas. O cartão Comercial separa o estado da Meta do conector local. O aviso de primeiro contato mostra a base e o acesso ao QR quando não há empresa pendente. O formulário pede confirmação antes de iniciar uma busca com fila automática sem investigação por IA. Este pacote usa a base da edição Limpo 14.6 e preserva os dados existentes.


## v14.8 — Estabilização

Esta versão prioriza a operação contínua acima de expansão do produto. O armazenamento de credenciais DPAPI e perfil QR permanece local; a base é escolhida pelo assistente e novos bancos começam pausados. A janela de aceite prévio é mantida. A retomada da fila local exige a mesma conta e base, sem mensagens de entrega incerta. A conexão tenta recuperação limitada de falhas transitórias, sem contornar revogações ou bloqueios. A investigação usa orçamento separado da descoberta para reduzir triagem vazia. O agente negocia dentro da oferta de R$ 99; o usuário assume fechamento, pagamento e condições fora da oferta. Hospedagem permanece opcional. Os testes integrados simulam provedores e WhatsApp; o equipamento Windows e serviços reais ainda exigem validação. Próxima prioridade: observar uma operação real autorizada antes de novas funcionalidades. Ver RELATORIO_ESTABILIZACAO.md (arquivo histórico da edição local; ver também o relatório v14.12).

### Ajuste pós-teste real — rendimento de prospecção

A meta de uma missão automática de novos sites refere-se à quantidade de leads encaminhados para primeiro contato, não aos resultados brutos de busca. Descoberta sobre uma amostra de até três vezes a meta (teto 100), investigação priorizada por rota de contato e ausência de website identificado, limites do provedor respeitados; sem inventar evidências ou recontatar histórico. O painel distingue empresas pesquisadas de encaminhamentos efetivos. Confirmação de contato e negociação permanecem no fluxo previamente definido. Quando a meta não puder ser atingida com os recursos disponíveis, apresentar resultado parcial. A taxa real será medida em novos ciclos.


### 15/12/2026 — Missão inteligente e atendimento multimodal

Implementado: interpretação do pedido de missão por Gemini, com confirmação explícita do formulário e fallback local; descoberta por termos separados e rota potencial sem site, reavaliação de registros novos não contatados e orçamento ajustável; laboratório comercial independente em um número próprio; transcrição e voz no canal QR via Gemini, com preferências locais, limites e diagnóstico. A prévia segue como imagem; na versão 14.8, a confirmação comercial real exigia aceite inequívoco escrito após a prévia (regra substituída pela v14.9 abaixo). O teste isolado pode simular o aceite sem alterar os dados comerciais. A autorização de mensagens reais e as pausas não foram modificadas.

Validação real pendente: rendimento com chaves de Gabriel, recebimento de áudio/PTT, reprodução de voz enviada, disponibilidade do modelo de síntese e teste no Windows. O sistema não necessita de nova configuração deliberada de credenciais; a validade externa continua sob controle dos serviços. Consultar RELATORIO_ATUALIZACAO_14_8.md.

### Reparo do laboratório (15/12/2026)

- Isolar problemas de consulta de telefone, resolução de ID brasileiro e LID, sem flexibilizar a identidade de destinatários comerciais.
- Permitir teste iniciado pelo segundo número próprio mediante código único; usar apenas o chat identificado e validado pelo serviço ou pela prova de recebimento.
- Apresentar falhas de tentativa no laboratório, sem depender de horário/limite comercial nem suspender outros chats; nenhuma repetição automática de envio incerto.
- Validar o circuito de ponta a ponta em HTTP com cliente simulado. Teste real no Windows continua necessário.

### Reparo de respostas do agente (15/12/2026)

- Normalizar pequenas diferenças entre relógio do serviço e do PC apenas para conversas vinculadas, preservando limites de elegibilidade e proteção contra replays.
- Exibir motivo quando uma entrada não gera resposta e instruir sincronização de relógio quando necessário.
- Validar saudação, entrada, resposta, áudio e consentimento com mocks que simulam relógio adiantado e histórico já existente. Teste real ainda depende do computador do operador.

### Áudio sem configuração extra (15/12/2026)

- Habilitar transcrição e síntese por padrão quando não houver configuração explícita. Preservar desativação feita pelo operador, avisos sobre o Gemini, cotas e isolamento de conversas.


## v14.9 — Skills, atendimento e qualidade da produção

Decisão: a equipe deve usar memória de conversa e evidências, não uma sequência rígida de palavras-chave. Direção interpreta e valida missões; Pesquisa diversifica consultas por ramo e canal; Análise prioriza elegíveis de maior score preservando a autorização; Comercial responde em linguagem natural, distingue dúvidas de decisões e gera briefing; Produção prioriza design e conteúdo pertinentes; Integração sinaliza falhas.

Os ramos inicialmente mapeados são pelúcias, barbearias, confeitarias, oficinas, estética e o perfil profissional de fallback. Cada perfil tem composição, paleta e fotografia ilustrativa local. Não são fotos das empresas, nem sites arbitrariamente criados por IA. Layout estático e dados confirmados permanecem a base segura do protótipo. A expansão para design individual e geração de novos elementos por cliente é futura.

Intenção clara de contratar em texto/transcrição após prévia gera fechamento humano, sem cobrança ou publicação; antes da prévia, a intenção real também exige aviso e pausa para confirmar os termos. Não se pede frase exata. No áudio, a confirmação do original é importante, e a falha de entrega não apaga a intenção registrada. A faixa global de compra e intervenção é persistida; reconhecimento de falha de envio não repete mensagens. O laboratório tem o mesmo percurso sem pedidos/pagamentos reais, inclusive fora do expediente. Somente o número próprio pode ter envio incerto reconciliado pelo fluxo de novo teste.

Banco SQLite 25 (backup antes de migrar), credenciais e QR preservados. Fontes das skills e limites: leadflow_agent/autopilot/AGENT_SKILLS.md. Resultados observados em testes simulados e pendências reais constam em RELATORIO_TESTES_V14_9.md (arquivo histórico da edição local; ver também o relatório v14.12).


## v14.10 — Produção desacoplada da conversa e demonstração online

### Decisão funcional
A proposta confirmada em 15/12/2026 é: interessado solicita prévia, comercial coleta o mínimo necessário em linguagem natural, fila de produção cria HTML com design adequado, conector entrega a imagem gerada e o link Netlify se já verificado. A tarefa não exige mensagem subsequente para executar. Em caso de espera HTTPS, o worker envia a imagem e verifica o link de forma independente até 15 minutos. Se verificado, entrega o link uma só vez, desde que a conversa continue elegível e a versão não tenha sido substituída. O comercial faz um lembrete único depois de quatro horas de uma interação real (90 s no laboratório). O aceite permanece como transferência a Gabriel.

### Regras de execução e segurança
- A autorização de contato anterior, recusas, limite e horário comercial, permissões, janela e handoff existentes permanecem. O laboratório opera apenas no número próprio vinculado; não inicia vendas ou pagamentos.
- REST Netlify: POST /api/v1/sites, POST /api/v1/sites/{site_id}/deploys com ZIP estático; GET do HTTPS e verificação exata do HTML. Token validado e armazenado no cofre, não exposto na API do frontend. Não compra domínio, não troca DNS, não altera plano.
- Prévias são demonstrações públicas por link aleatório, com noindex e CTA ilustrativo; sem contato pessoal, pagamento ou formulário. Novo deployment por nova versão para preservar o endereço já enviado, sem publicação automática de dados sensíveis detectados. Não realiza remoção automática de sites antigos; gerencie no Netlify.
- Estado local persistido no SQLite 26. Limite de tentativas por mês do banco: padrão 10, ajustável 1–20. POST incerto não é repetido; apenas GET de verificação pode ser repetido. Quando o limite acaba, mantém a imagem. Em caso de reinício com envio WhatsApp incerto, a regra anterior de reconciliação continua.
- O status do agente Produção mostra fila, verificação de link ou falhas recentes. O painel Netlify mostra estados por versão, URLs confirmadas e entrega. O agente não declara que um trabalho foi finalizado sem execução.
- Integração autorizada uma vez por usuário. Token Netlify não foi obtido ou testado ao vivo neste ambiente. Validação por simulação de API e conector, migração, suíte Python e build. Consulte RELATORIO_TESTES_V14_10.md (arquivo histórico da edição local; ver também o relatório v14.12).

Fontes: documentação oficial Netlify, https://docs.netlify.com/api-and-cli-guides/api-guides/get-started-with-api/ ; https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/credit-based-pricing-plans/ ; https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/billing-faq-for-credit-based-plans/ .


## v14.11 — Marco de qualidade obrigatório (15/12/2026)

**Decisão vigente:** substitui a entrega parcial descrita em v14.10 e a síntese de voz das versões anteriores. Produção e Qualidade são papéis separados, não uma autocertificação. Direção, pesquisa, análise, comercial, atendimento e produção existentes são preservados.

Fluxo: pedido natural → briefing confirmado → plano visual estruturado Gemini → HTML estático seguro → renderização Chromium local em 1080/390 px → revisão multimodal independente, com referências pertinentes → reprovação e revisão ou aprovação rastreável → deploy Netlify → verificação HTTPS do conteúdo → fila comercial, imagem aprovada + URL em uma entrega. Qualquer falha impede a saída do material. Revisão automática até seis vezes por ciclo, com alerta e nova revisão explícita preservando histórico. Não se presume sucesso externo.

Critérios: relevância, direção de arte, tipografia, composição, usabilidade, mobile, precisão factual; notas individuais ≥85, média ≥90 e nenhuma falha. Verificações técnicas: contraste, hierarquia, CTA, assets, âncoras, dimensões, overflow. Catálogo de vinte referências reais em sete segmentos, sem copiar identidade ou usar as imagens de referência nos sites produzidos. As fotos ilustrativas próprias são distintas. Design selecionado pelo modelo e renderizado via templates controlados; outros ramos podem exigir novas referências/imagens.

Atendimento: o áudio recebido é transcrito por padrão (desativação expressa preservada), sem geração de voz. A intenção de compra em áudio/texto gera o alerta antes de qualquer envio, sem frases mágicas. Respostas ao público usam “equipe” e não o nome do responsável, salvo pergunta explícita. Acompanhamento único e aceite humano de fechamento mantidos.

Operacional: SQLite 27 mantém dados e preferências. Netlify requer ativação única se ainda não ativado; token existente não é substituído, não há compra/domínio/checkout. Verificação de deploy não é autenticação: demonstração pública por link, sem dados de contato real. Limites de custos preservados. Não interrompe a operação dos outros agentes se uma prévia não passar. Validação e limitações no RELATORIO_TESTES_V14_11.md (arquivo histórico da edição local; ver também o relatório v14.12).


## v14.12 — Recuperação do conector de WhatsApp

Falha de consulta anterior à autorização final do transporte não significa entrega incerta nem transferência humana. O agente tenta até três consultas no mesmo trabalho, com 30/90 s mínimos e políticas de operação preservadas. A divergência de identidade não permite tentativa automática; rota LID só é aceita com associação do provedor ao telefone exato. Entrada recente comprovada da conversa vinculada pode confirmar a rota. Se não resolver, sinaliza lookup_hold separado de human, permitindo nova entrada válida retomar o atendimento. Recusa, revogação, fechamento, transferência manual e envio incerto não retomam automaticamente.

Para alertas antigos da v14.11 e os novos, o operador pode escolher explicitamente retomar a saudação comprovadamente não enviada ou confirmar que já fez contato autorizado e devolver atendimento para futuras mensagens. Alertas vistos permanecem consultáveis na recuperação. Não altera históricos de entrega, não inventa recibo e não reprocessa mensagens anteriores descartadas em modo humano. Migração 28 aditiva, mesma base e perfil.

## Publicação do código no GitHub

A edição pública mantém a v14.12, os testes, as licenças e o plano atual. Não inclui dados locais, configurações privadas, builds ou históricos de entrega redundantes. As vinte imagens de pesquisa de terceiros foram substituídas por vinte pranchas ilustrativas originais; o catálogo é autocontido. O limiar de qualidade e fluxo de aprovação permanecem inalterados.


## Registro de conclusão C0–C1 — 20/12/2026

Candidata Alpha 0.2.0a10, baseada na v14.12 e na calibração de skills C3. O objetivo vigente é estabilizar o fluxo atual antes de ampliar o produto. C0/C1 foram implementadas e exercitadas em ambiente isolado; confirmação do Windows, sessões e três missões reais permanece pendente. A01 corrigido, seleção/restauração do banco protegida e deduplicação por histórico de contato. Sem nova migração, integração ou alteração de oferta/cotas. Próxima porta de engenharia: C2 (entrada de novos interessados, negociação e handoff), condicionada ao plano de validação. Consultar [registro C0–C1 e casos de aceitação](docs/CONCLUSAO_C0_C1.md). Não declarar Beta antes de C0–C5.


## Registro C2–C3 — 20/12/2026

Candidata 0.2.0a11, escopo congelado. Entrada espontânea comercial aceita pedido explícito sem busca e sem cota de prospecção; saudações pessoais não entram. Produção de prévias separada do transporte; auditoria estética >=8/10 e evidência vinculada aos hashes, cota diária compartilhada. Não alterar identidade, oferta, credenciais ou banco. Evidência e pendências em [CONCLUSAO_C2_C3.md](docs/CONCLUSAO_C2_C3.md). Homologação real Windows, segundo celular, Gemini/Netlify (quando autorizados), três prévias avaliadas por pessoa e piloto continuam condições para Beta.

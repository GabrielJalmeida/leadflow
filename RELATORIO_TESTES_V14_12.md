# LeadFlow 14.12 — Recuperação da consulta e atendimento WhatsApp
Data: 15/12/2026. Base: v14.11 Qualidade e Atendimento. Pacote Python 0.2.0a9.

## Diagnóstico
Na v14.11, uma resposta de consulta não localizada antes do envio chamava stop(), cancelava os trabalhos e marcava a conversa como human. O recebimento ignorava novas mensagens nessa situação. A captura de tela do usuário mostrou quatro falhas; ele confirmou que conseguiu abrir uma conversa manualmente. Não foi possível confirmar a causa específica sem o WhatsApp do seu PC; os testes cobrem instabilidade de consulta, LID confirmado e mensagens reais recebidas no número autorizado por meio de transporte simulado.

## Correção
- LID só aceita se mapeado pelo serviço ao telefone autorizado exato. Não adivinha nono dígito, não aceita telefone divergente; cache temporário de rota comprovada por mensagem recebida no mesmo número durante a sessão.
- Falhas de consulta comprovadamente anteriores ao despacho: no máximo três consultas, atrasos mínimos de 30/90 s. Fila preservada, sem intervenção imediata. Identidade divergente ou entrega incerta não repetem automaticamente.
- Após tentativas, estado lookup_hold para falhas de consulta não ambíguas. Entrada válida do número vinculado restaura o agente. A pausa humana deliberada, recusa, autorização revogada e compra fechada não são retomadas automaticamente.
- Botão Tentar envio novamente para primeiro contato comprovadamente não enviado, após confirmar que não houve envio manual. Botão Devolver atendimento ao agente após contato autorizado manual. Alertas antigos compatíveis são recuperáveis, inclusive os já vistos, em Conversas → WhatsApp local → Recuperação de contatos. Não reenvia mensagem antiga no modo manual, não reproduz entradas descartadas em modo humano.
- SQLite 28 aditivo com backup. Mantém banco, credenciais e perfil QR. Os demais recursos v14.11 permanecem.

## Verificação
- Backend: 377 aprovados, 1 ignorado (DPAPI exige Windows), 5 subtestes aprovados, 2 avisos.
- Node: 14 aprovados, 1 ignorado (Chromium não disponível nesta sessão), 0 falhas.
- Frontend: build TypeScript/Vite concluído; aviso de chunks superiores a 500 kB.
- Wheel Python: 0.2.0a9 construído.
- Novos cenários: consulta transitória seguida de sucesso sem alerta; três falhas seguidas e recuperação por entrada; devolução de alerta antigo após contato manual mesmo marcado visto; divergência e envio incerto não recuperados automaticamente; entrada durante espera cancela saudação; migração de 27 para 28 e nova tentativa explícita; recusa durante espera respeitada. Conector: LID exato, rota recente e rejeição de mapeamento divergente.
- A sessão real de WhatsApp, Gemini e Netlify do usuário não foi acionada. Não há garantia de que o caso específico de Recife seja solucionado sem nova validação local. Sem executável Windows recompilado; ZIP contém fonte, frontend compilado e inicializador.

## Atualização
Fechar programa/CMD, extrair sobre a pasta atual e abrir Iniciar-LeadFlow.cmd. Não apagar banco, sessão ou credenciais. No caso dos quatro alertas anteriores, escolher a ação correspondente ao que ocorreu de fato: se não enviou nada manualmente, tentar novamente; se enviou a mensagem autorizada, devolver atendimento ao agente.

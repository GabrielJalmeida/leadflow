# C4 — defeito de homologação real: HTTP 400 (Alpha 0.2.0a12)

## Evidência e causa
Em 20/12/2026 o operador testou a produção no laboratório com WhatsApp local conectado e recebeu o alerta “Seis tentativas sem aprovação. Gemini indisponível (HTTP 400). Nenhuma aprovação.” A produção ficou bloqueada, conforme a regra de qualidade. Não foi capturado o corpo da resposta real do Gemini.

Reprodução local na a11: `schema(Design)["properties"]["type"]` retornava uma string contendo a representação Python de um objeto. O conversor interpretava o nome do campo de tipografia como uma palavra-chave JSON Schema. Conforme a definição REST de Schema, cada entrada do mapa `properties` deve ser um objeto Schema (https://ai.google.dev/api/caching#Schema). A versão corrigida retorna `{"type":"STRING","enum":["serif","sans"]}` e preserva nomes de campos, enumerações, tipos e objetos aninhados. O limite `minItems` usa a representação string do contrato REST; Pydantic continua validando a estrutura e os limites locais. A causa de uma requisição inválida foi reproduzida; sem a resposta original não é possível demonstrar que era a única causa do 400 no computador do operador.

## Escopo
- Conversão corrigida e teste na fronteira do cliente HTTP para direção de arte e auditoria.
- HTTP 400 interrompe na primeira rejeição, registra a etapa e emite alerta, sem novas chamadas automáticas, sem publicação ou entrega. A tentativa pode ser refeita pelo botão de revisão após a correção. Reprovações estéticas continuam com até seis tentativas.
- Nenhuma mudança no esquema SQLite (28), cofre, sessão WhatsApp, fila comercial, prompt de qualidade, frontend, publicação final ou aparência dos agentes. Nenhum relaxamento nos critérios de aprovação.
- A versão permanece Alpha; não marca C4 concluída.

## Testes
- Python: 403 aprovados, 1 ignorado (DPAPI exige Windows), 5 subtestes aprovados. Duas advertências de depreciação das dependências.
- Dois novos casos: a chamada HTTP é interceptada (não se substitui `generate`), o esquema real é validado, simulam-se HTTP 400 na direção de arte e auditoria. Não há reenvio automático; após a ação de nova revisão, a aprovação simulada resulta em uma única entrega com imagem e link verificado.
- Conector Node, sem alterações: 15 aprovados, 1 ignorado.
- Wheel Python 0.2.0a12: gerado. Frontend compilado da a11 mantido sem alteração.
- Não houve chamadas de rede reais ao Gemini, Netlify ou WhatsApp. Nenhuma homologação Windows ou verificação de qualidade estética real nesta correção.

## Reteste com os dados existentes
1. Pause os agentes e faça backup SQLite. Feche o servidor antigo, extraia a correção em outra pasta e execute Iniciar-LeadFlow.cmd. Use o mesmo usuário Windows e mantenha o banco, cofre e sessão originais. Não execute reset. Se usava um .env privado, preserve-o localmente.
2. Retome agentes e fila local, se pausados. O laboratório pode funcionar fora do horário comercial.
3. Abra Conversas → WhatsApp local · QR → Agente de qualidade · aprovação obrigatória. Na prévia bloqueada, clique em Revisar novamente. Se a conversa de laboratório foi encerrada, reutilize o número e faça novo pedido no segundo celular.
4. Verifique a transição para revisão, publicação e entrega da imagem mais link de prévia. O Netlify já configurado e habilitado continua necessário para entregar a dupla.
5. Se ainda aparecer HTTP 400, anote a etapa indicada no alerta e o modelo configurado (sem chave API); a causa restante precisa ser reproduzida com a integração real. Não apague a sessão nem substitua as chaves para contornar esse erro.

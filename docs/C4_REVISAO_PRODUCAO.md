# C4 — correção do ciclo Produção ↔ Qualidade (Alpha 0.2.0a13)

## Ocorrência real
O operador mostrou as tentativas 2 a 6 da nova prévia no laboratório. O Gemini já devolvia pareceres válidos, mas reiterava foto de escritório irrelevante para artesanato e imitação estrutural das referências. A entrega foi corretamente vetada.

## Causas reproduzidas por inspeção
1. O parecer integral e o plano anterior eram registrados em `local_preview_reviews`, mas a direção de arte só recebia o campo `note` truncado em 500 caracteres; não recebia a estrutura do plano que realmente gerou o site.
2. O renderizador tratava nicho desconhecido como `professional`, com uma fotografia fixa de escritório. O modelo só podia ligar/desligar a imagem, não buscar outra. Sem foto, todos os layouts colapsavam numa única estrutura editorial.
3. Referências internas fictícias usavam imagens do mesmo acervo próprio. A instrução ambígua podia confundir reutilização da foto ilustrativa com reprodução integral do visual.

## Correção
- Repassar crítica completa (até o limite já validado de 1600 caracteres), notas, problemas e planos efetivos de até 12 revisões recentes. Preservar o vínculo explícito na ação manual “Revisar novamente” (registro de contexto na tentativa 0, sem representar aprovação nem consumir tentativa).
- Informar ao produtor o ramo concreto e as capacidades reais do renderizador. Nichos sem correspondência no acervo não usam fotografia de escritório. Veto de foto retira a imagem em vez de repeti-la.
- Evitar reaplicar uma combinação já recusada e, diante de veto de composição, exigir outra estrutura. Se a IA repetir o plano, aplicar alternativa válida de layout/paleta/tipo/foto; bloquear candidato de HTML idêntico. Registrar o plano efetivamente renderizado.
- Split, editorial e banner possuem composição distinta mesmo sem fotografia, com ajustes de catálogo. Os exemplos internos continuam servindo de referência de qualidade, com uma segunda referência de outro ramo para comparar princípios; não copiar layout, texto ou marca. Compartilhamento lícito de uma foto ilustrativa própria não dispensa pertinência.
- Manter o veto original: estética >=8/10, dimensões >=85, média >=90, ausência de falhas, aprovação explícita e checks técnicos; somente imagem + link da versão aprovada e verificada podem ser enviados. Até seis tentativas, sem insistir após HTTP 400. Nenhuma nova integração, pagamento, mudança de base ou sessão.

## Limitações
Não existe busca/geração de imagens personalizadas no runtime. O caso artesanal sem foto pertinente usa uma composição tipográfica; o agente continua livre para reprová-la. Mudanças estruturais não provam beleza ou adequação comercial e não significam que o Gemini real aceitará. Não houve chamada real a Gemini/WhatsApp/Netlify no teste. A versão permanece Alpha.

## Regressão
Novos testes reproduzem repetição intencional do mesmo plano, parecer maior que 500 caracteres, histórico e continuidade do botão de revisão, ausência de foto imprópria, variação efetiva de HTML e uma única entrega simulada após aprovação. Testes adicionais cobrem veto de foto quando há uma imagem e três layouts sem fotografia. O script de browser foi expandido para três composições artesanais, além dos exemplos anteriores. A execução local com /usr/bin/chromium falhou porque não havia o executável real instalado; não declarar homologação visual local.

## Roteiro de homologação
Feche o servidor, preserve banco e sessão, extraia a13. Em Conversas → WhatsApp local · QR → Agente de qualidade, clique em Revisar novamente na última prévia bloqueada do laboratório. Verifique se as próximas críticas evoluem e se a publicação da imagem + link só acontece após aprovação. Se houver novo bloqueio, envie o parecer; não diminua a régua de qualidade. A C4 continua em aberto.

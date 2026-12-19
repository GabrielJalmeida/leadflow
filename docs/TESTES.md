## v14.4 · 14/12/2026

300 testes Python aprovados, 1 ignorado (Windows), 5 subtestes e 2 avisos. Seis testes Node aprovados. Build TypeScript/Vite concluído com aviso de tamanho. Chromium com dados fictícios validou abertura, Escape, retorno à janela, largura de 390 px e requisição única de confirmação. Testes de API verificaram recusa de dados alterados, autorização, duplicidade, fila e resposta simulada. Sem mensagem real, teste de conta externa ou compilação de EXE.

## v14.3

299 testes Python aprovados, 1 ignorado por exigir Windows, 2 avisos. Seis testes Node aprovados. Build do frontend e navegação em Chromium verificados. O teste de envio autorizado usou um conector simulado, verificou telefone, mensagem personalizada e ausência de segunda chamada. Sem envio real ou compilação Windows.

## v14.2 · 14/12/2026

298 testes Python aprovados, 5 subtestes, 1 exclusão de Windows, 2 avisos. Seis testes Node aprovados. Build TypeScript/Vite e navegação Chromium aprovados. A abertura do navegador padrão e os eventos de saída da conta foram simulados. Validados o endereço, destinatário, personalização, pausa, deduplicação, pulo, confirmação e resposta posterior. O build sinalizou módulos grandes. Sem EXE ou contato real.

# v14.1 · Alerta de aceite

Teste em Chromium com banco temporário e venda fictícia. Conferidos aparecimento sem recarga, troca de seção, persistência após recarregar, largura de 390 px, destino do link sem abri-lo, retorno sem baixa e retirada após Já assumi. A API também foi exercitada com conector desligado. Suíte Python com 295 aprovados e uma exclusão de Windows. Build TypeScript e Vite concluído, com aviso de tamanho. Nenhuma venda real foi realizada.

# LeadFlow v14 · 14/12/2026

- Python em Linux, 295 testes e cinco subtestes aprovados. Um teste ignorado por exigir DPAPI do Windows. Dois avisos de depreciação.
- Conector Node com Chromium local, cinco testes aprovados incluindo geração de JPEG a partir do HTML da aplicação, legenda e destinatário simulado.
- TypeScript e Vite concluídos com aviso de tamanho dos módulos. Testes de interface em Chromium com WebGL 2 desabilitado e com SwiftShader, sete destinos e larguras de 390, 1024 e 1440 px após volta ao 2D.
- Banco isolado, importação e revogação, respostas além da terceira mensagem, alteração de serviços, retorno único, aceite explícito, produção, alerta de venda e baixa pelo operador exercitados. A seleção de ações do Gemini foi simulada.
- O Windows, o novo inicializador CMD, o EXE, a conta real do WhatsApp, o Gemini remoto e a hospedagem não foram testados. O canal QR é experimental. Não houve envio real. A validação de integração usou substitutos locais dos serviços externos.

---

# LeadFlow v13 · Validação local de 14/12/2026

| Verificação | Resultado |
|---|---|
| python -m pytest -q -rs | 291 aprovados, 5 subtestes aprovados, 1 ignorado por exigir DPAPI no Windows, 2 avisos |
| npm --prefix whatsapp-connector test | 4 aprovados |
| npm --prefix frontend run build | TypeScript e Vite aprovados. Módulo 3D com 1.338,50 kB antes de gzip, 410,68 kB após gzip. Aviso de tamanho do bundle |
| scripts/smoke_ui.py | Chromium com WebGL 2 desativado, retorno automático à sala 2D, sete áreas, navegação e larguras de 390, 1024 e 1440 px aprovados após correção dos controles |
| Mesmo teste com LEADFLOW_CHECK_3D=1 | Chromium com SwiftShader, cinco etiquetas, abertura e fechamento de detalhes, rotação, aproximação, ampliação, troca para 2D e navegação aprovados. A checagem das três larguras ocorreu após a troca para 2D |
| git diff --check | Sem erros |

A captura usa dados isolados. Para repetir os testes de interface, configure PYTHONPATH para a raiz do projeto e CHROMIUM para o binário local. O servidor de teste usa a porta 18765. O navegador bloqueia tráfego externo. A suíte de publicação utiliza respostas simuladas. Não houve envio de WhatsApp, publicação real, cobrança, build do executável Windows nem avaliação de desempenho em GPU física.

---

# LeadFlow v11 · Relatório de validação

**13/12/2026 · Pacote 0.2.0a2 · Linux, Python 3.12.16, Node 24.24.0, Vite 8.3.0 e Chromium**

## O que passou

| Verificação | Resultado observado |
|---|---|
| Suíte de referência antes dos testes novos | 262 aprovados e 1 ignorado |
| Pytest em cópia extraída sem dados do usuário | **277 aprovados, 1 ignorado, 5 subtestes aprovados, 2 avisos** em 5,98 s |
| TypeScript e Vite | Build de produção concluído. JavaScript de 608,44 kB e CSS de 116,63 kB antes de gzip |
| Desktop em diretório de dados isolado | FastAPI e Uvicorn encontrados, frontend compilado, porta 8765 disponível e pasta gravável |
| Navegador com API e banco locais | Sete destinos e subabas exercitados sem erros registrados de página, console ou respostas HTTP. Verificações de largura do documento em 390, 1024 e 1440 px |
| Controle de versão local | git diff --check sem achados. Nenhum push ou release |
| Pacote | Verificação CRC e conferência do conteúdo com a v10. Fontes, frontend compilado e documentação. Sem banco, cofre, arquivo .env real, node_modules ou executável |

O teste de DPAPI em tests/test_installation_phase.py exige Windows. Os avisos de Python são de compatibilidade futura entre pytest e AnyIO e entre o cliente de testes Starlette e httpx. O Vite alertou que o pacote JavaScript principal excede 500 kB. Os módulos do frontend estavam instalados no ambiente de build. A instalação npm do zero no Windows e o workflow remoto ainda precisam de validação.

## Cobertura acrescentada

- **Conexão**. Conta incorreta, solicitação de outra origem, credenciais omitidas nas respostas, verificação sem regravação, inscrição sem confirmação, túnel obsoleto, inscrição sem recebimento e diagnóstico sem IA. As consultas à Graph API foram substituídas por respostas de teste.
- **Operação**. Triagem idempotente, abertura individual sem criar consentimento, limite diário, histórico da mensagem, confirmação duplicada, pedidos para parar, pausa persistente e nenhuma repetição ao retomar respostas canceladas.
- **Dados**. Simulação de banco anterior com duas tabelas ausentes, comparação de estrutura com banco novo e preservação de mensagem na fila. Não utilizou o banco do Gabriel.
- **Interface**. Teste de cores CSS centralizadas e roteiro Playwright com três empresas fictícias. Validou a permanência de dois itens após pular e recarregar, Enter no editor, histórico do navegador, edição da saudação, URL de WhatsApp capturada localmente, avanço após confirmação, pausa e retomada, quadro comercial e caminho do celular para a configuração de teste.

## Limites da validação

A conexão real já havia sido confirmada pelo proprietário na versão anterior. O navegador interceptou a abertura do WhatsApp e os testes de webhook usaram assinaturas de exemplo. Nenhum contato real foi acionado. Não houve consulta a contas Meta reais, publicação de webhook, chamada de IA paga, hospedagem, cobrança ou teste de entrega comercial com clientes. A verificação da conexão salva é preferível à reconfiguração.

O executável Windows não foi produzido. A verificação final de uso real inclui conferir o caminho do banco no mesmo perfil, validar o número já cadastrado, receber uma mensagem de teste de um contato autorizado e verificar que o histórico registra uma única resposta. Evite usar uma inscrição temporária sobre um webhook que já funciona.

## Reprodução

A partir da raiz em ambiente virtual de desenvolvimento, com Node disponível e sem credenciais reais, execute os comandos abaixo. O teste de navegador também aceita CHROMIUM com o caminho do navegador instalado.

```sh
python -m pip install -e ".[api,browser]" pytest httpx
python -m pytest -q -rs
npm --prefix frontend ci
npm --prefix frontend run build
python -m playwright install chromium
python scripts/smoke_ui.py
python -m leadflow_agent.desktop --diagnose
```

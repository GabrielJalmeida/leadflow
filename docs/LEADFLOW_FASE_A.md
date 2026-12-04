# LeadFlow — Fase A, primeira entrega

4 de dezembro de 2026. Registro de execução do Plano Mestre v3.0.

## Base conferida

O snapshot `leadflow.zip` tem a branch `main` no commit `8c019593456d9bade56b448f8dd2328fbc054cd0`, identificado como `feat: establish LeadFlow 0.2.0 alpha baseline`. O mesmo hash foi confirmado na `main` remota via `git ls-remote`. Desconsiderando diferenças de CRLF, o snapshot contém oito arquivos rastreados alterados e oito arquivos novos. Os 16 caminhos correspondem ao inventário Slate Studio e ao hotfix de propostas do plano. Os ZIPs individuais seguem sem comparação byte a byte. Os manifests e o lockfile do snapshot coincidiam com o commit base.

Versões verificadas no executor Linux: LeadFlow `0.2.0a1`, frontend `0.1.0`, Python `3.12.16`, FastAPI `0.141.1`, Uvicorn `0.52.1`, Node `24.22.3`, npm `11.19.1` e Vite `8.3.0`. O Python pertencia ao ambiente do executor. O health check reportou Gemini, Tavily, Brave e Outscraper sem configuração. O caminho do SQLite de teste foi injetado via `LEADFLOW_DB`. O `.env` e o banco original do ZIP ficaram fora da cópia de testes.

## Correções verificadas

| Sintoma | Correção |
|---|---|
| Proposta ausente no painel de detalhes | O painel renderiza o editor existente. A chave e o formato do rascunho em `localStorage` foram preservados. |
| Campo de observações internas incluído no texto comercial | A cópia inclui título, texto, investimento e prazo. As observações permanecem no rascunho. O contexto padrão para IA omite os campos de telefone e e-mail. |
| Follow-up gravado sem atualizar o painel | Agendar e limpar atualizam os detalhes e as listas. Falhas aparecem junto ao formulário. O registro de interações atualiza a etapa comercial e o Pipeline. |
| Contatos e dados do site ausentes em alguns fluxos | Biblioteca, fila, follow-ups e respostas de atualização usam o mesmo contrato de lead para o frontend. |
| Cancelamento exibido como falta de candidatos | O painel informa o cancelamento e mantém os resultados disponíveis quando retornados. |
| Vite atendia o health check com HTML no modo dev | Os scripts npm apontam explicitamente para a configuração TypeScript com o proxy da API. |
| Reinício seguido falhava com porta ocupada no Linux | O socket do launcher reutiliza a porta em POSIX após o encerramento. Uma instância concorrente ainda recebe o diagnóstico de porta ocupada. |

A entrega preserva a estratégia de pesquisa, o tema Slate Studio e as versões fixadas no lockfile. Nenhuma alteração de schema, migração ou dependência do aplicativo foi necessária.

## Validação

| Verificação | Resultado |
|---|---|
| Backend antes e depois | 214 testes passaram no snapshot original. 215 passaram com o patch. O caso novo compara os dados de um lead devolvidos pela biblioteca, fila, follow-ups e histórico. |
| Produção | `tsc -b` e `vite build` passaram a partir do lockfile existente. |
| Modo integrado | FastAPI serviu a interface compilada e respondeu ao health check. Porta ocupada e reinício imediato foram verificados. O SQLite utilizado era o temporário esperado. |
| Modo dev | Chromium abriu o Vite, carregou o health check pelo proxy e exibiu Configurações com os dados da API. |
| Fluxo no Chromium | Pesquisa qualificada com filtro e resultado parcial, pesquisa livre, cancelamento, seleção por teclado, preparo de contato, fila, aceite, Pipeline, histórico, follow-up, preferências e recarga. O fluxo usou React, FastAPI, o motor de pesquisa e SQLite com uma fonte de descoberta fictícia. Nenhum erro inesperado da API ou JavaScript apareceu nesse fluxo. |
| Propostas | Cópia comercial sem observações internas, recarga do rascunho, troca de lead, JSON inválido, falha simulada da área de transferência e uso de prompt personalizado após reabrir a página. |
| Inspeção visual | Capturas em 1366×768, 1920×1080, 900×700 e 390×844. A navegação em largura de celular usa rolagem horizontal. A inspeção foi amostral. |

## Instalação no Windows CMD

Feche o LeadFlow e guarde uma cópia dos arquivos listados abaixo. Extraia o patch incremental na pasta do LeadFlow que já contém o Slate Studio e o hotfix, usando a raiz com `pyproject.toml`. Mescle as pastas e permita a substituição dos arquivos listados. O ZIP tem caminhos relativos à raiz e nenhuma remoção.

Em um CMD separado, com o Python que já executa o LeadFlow:

```cmd
python -c "import sys, uvicorn; print(sys.executable, uvicorn.__version__)"
set "LEADFLOW_DB=%TEMP%\leadflow-fase-a-%RANDOM%-%RANDOM%.db"
python -m unittest discover -s tests -v
scripts\build-desktop.bat
```

Feche esse CMD depois do teste para encerrar o override temporário de `LEADFLOW_DB`. Na sessão que usa sua configuração habitual, execute `scripts\start-desktop.bat`. O health check fica em `http://127.0.0.1:8765/api/v1/health`. Para o modo dev, use `python -m leadflow_agent api` na raiz e `npm run dev` em `frontend`, com o modo integrado encerrado.

## Arquivos e reversão

- `frontend/package.json`
- `frontend/src/App.tsx`
- `frontend/src/components/LeadInspector.tsx`
- `frontend/src/components/ProposalPanel.tsx`
- `frontend/src/store/useWorkspaceStore.ts`
- `frontend/src/workspace-theme.css`
- `leadflow_agent/api.py`
- `leadflow_agent/desktop.py`
- `leadflow_agent/storage.py`
- `tests/test_lead_lifecycle.py`
- `docs/LEADFLOW_FASE_A.md`

Se for necessário reverter, restaure os dez arquivos de código e testes a partir do backup anterior ao patch e remova este registro. Rode `scripts\build-desktop.bat` para recompilar a versão restaurada. Use o backup local como referência, pois a branch remota ainda está no commit anterior ao Slate Studio.

## Gate A pendente

Busca pós-patch com providers reais e benchmark 8.4.4 ainda pendentes. O documento histórico do benchmark registra uma amostra diagnóstica excluída da contagem oficial. O gate exige pelo menos cinco casos e 50 leads reais revisados. Os testes desta entrega usaram dados fictícios, sem custo de provider. Também falta rodar os scripts CMD na instalação Windows e confirmar os fluxos com as preferências reais do operador. Os rascunhos continuam restritos à origem e ao perfil do navegador em que foram salvos. Nenhum commit ou push foi realizado nesta entrega.

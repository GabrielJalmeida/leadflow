# LeadFlow — Patch 04

Acompanhamento da pesquisa e diagnóstico de resultados parciais. Base de aplicação: Patch 03.

## Mudanças

- O painel da pesquisa exibe a etapa atual do motor, incluindo descoberta, investigação, auditorias, classificação e gravação, quando executadas. A interface atualiza pelo mesmo endpoint de status.
- Os contadores usam as consultas registradas no motor, os candidatos únicos e os limites efetivos de uso da execução. O número de candidatos elegíveis aparece depois da avaliação dos filtros. Consultas e chamadas de provedor são contagens diferentes.
- O resumo parcial mostra a meta solicitada, as oportunidades retornadas, quantas empresas já estavam na base, quantas foram rejeitadas e os motivos registrados pelos filtros. O mesmo candidato pode aparecer em mais de um motivo.
- Ao cancelar, a interface aguarda a operação em curso e exibe os resultados parciais disponíveis. Uma resposta de status atrasada não substitui o estado de cancelamento confirmado.
- O progresso fica em memória enquanto a API estiver aberta. O resultado e os dados comerciais usam a persistência existente.

## Como aplicar

Feche o app, guarde cópias dos arquivos substituídos e extraia o ZIP na pasta que contém `pyproject.toml`. Rode no CMD:

```cmd
scripts\build-desktop.bat
scripts\start-desktop.bat
```

Não há mudança no schema SQLite nem dependência nova do aplicativo. Para reverter, restaure os arquivos substituídos pelo backup do Patch 03, remova o novo painel e o teste acrescentado, e recompile.

## Verificação

- 222 testes Python passaram.
- Build TypeScript e Vite aprovado.
- React, FastAPI, motor de pesquisa e SQLite foram verificados juntos no Chromium com uma fonte e um investigador de teste. O cenário cobriu descoberta, investigação, uso do limite de busca, motivo do filtro de Instagram, cancelamento e preservação dos resultados parciais.
- O benchmark com dados e provedores reais fica fora deste ciclo.

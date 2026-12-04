# LeadFlow — evidências e identidade dos leads

Entrega incremental sobre o patch da Fase A, em 4 de dezembro de 2026. Cobre as melhorias de evidências, identificação entre pesquisas, resumo de resultados e limite de visualização do Pipeline.

## O que mudou

- **Painel de detalhes.** Fontes e verificações agrupam as evidências disponíveis por campo. Cada evidência mostra a origem, a data registrada e o link quando existir. A listagem descoberta é exibida com seu próprio rótulo. O painel diferencia site ainda sem confirmação, site não localizado após investigação, site identificado e checagem inconclusiva. Registros antigos com evidência recebem o painel a partir dos dados já salvos.
- **Identidade persistida.** O aplicativo mantém as chaves SQLite existentes e atribui identificadores permanentes aos novos registros. O cruzamento considera nome, cidade, estado, endereço, celular e identificadores de fonte, quando disponíveis. Domínio compartilhado por si só não une negócios distintos. Se a evidência apontar para mais de um registro, a busca evita uma associação automática. Quando há correspondência, contatos e site já registrados são preservados se a nova observação vier incompleta. A transação de gravação resolve a chave com a base atual.
- **Pesquisas.** A exclusão de empresas já salvas usa a mesma lógica de identidade. Os resultados parciais mostram consultas e descartes por registros já na base, além dos contadores anteriores. A contagem de descartes registra ocorrências, de modo que uma empresa encontrada por várias consultas pode aparecer mais de uma vez no contador.
- **Pipeline.** A coluna passa a exibir todos os cartões da etapa.

Chaves existentes de rascunhos, interações, follow-ups e fila seguem válidas. O patch usa os campos já presentes no banco e não exige migração ou dependência adicional. Cadastros históricos já duplicados permanecem como estão. Uma empresa com sinais insuficientes ainda pode ser tratada como nova para evitar combinação indevida.

## Aplicação no Windows CMD

1. Encerre o LeadFlow. Guarde uma cópia dos arquivos que serão substituídos e, para poder reverter os dados, copie também seu SQLite enquanto o aplicativo estiver fechado.
2. Extraia o ZIP na pasta que contém `pyproject.toml`, após ter aplicado o patch da Fase A. Mescle as pastas e permita a substituição dos arquivos correspondentes.
3. Na raiz, execute os comandos abaixo. Pressione uma tecla quando o build terminar antes de rodar o segundo comando.

```cmd
scripts\build-desktop.bat
scripts\start-desktop.bat
```

Abra uma empresa, confira **Fontes e verificações**, e compare uma busca repetida para ver o contador de empresas já registradas. Pelo menos uma busca qualificada com investigação ativada é necessária para aparecerem as evidências geradas por essa etapa.

## Validação

- 219 testes Python passaram, com regressões para chaves legadas, histórico comercial, unidades com domínio compartilhado, exclusão de empresas em uma nova pesquisa e contrato de evidências.
- Build de produção TypeScript e Vite aprovado.
- Fluxo integrado no Chromium com fonte fictícia e SQLite temporário. Foram testados fontes e links, estado inicial do site, 13 cartões na mesma coluna, pesquisa parcial e repetida, proposta, fila, follow-up, preferências e cancelamento.
- Benchmark 8.4.4 com dados reais segue pendente. As regras foram verificadas com casos controlados, sem medir a taxa de acerto dos provedores na instalação Windows.

## Arquivos

- `frontend/src/App.tsx`
- `frontend/src/components/LeadInspector.tsx`
- `frontend/src/components/LeadSources.tsx`
- `frontend/src/lib/types.ts`
- `frontend/src/workspace-theme.css`
- `leadflow_agent/agent.py`
- `leadflow_agent/contracts.py`
- `leadflow_agent/dedupe.py`
- `leadflow_agent/enrichment.py`
- `leadflow_agent/models.py`
- `leadflow_agent/search_service.py`
- `leadflow_agent/storage.py`
- `tests/test_identity_evidence_workflow.py`
- `docs/LEADFLOW_PATCH_EVIDENCIAS_IDENTIDADE.md`

Para reverter o código, restaure os arquivos substituídos a partir do backup da Fase A, remova as três adições (`LeadSources.tsx`, o teste novo e este documento) e recompile. A versão anterior lê as chaves novas, mas sua pesquisa pode redescobrir empresas gravadas com elas. Se precisar reverter também os dados, faça antes uma cópia do SQLite atual. Restaurar o backup anterior devolve a base ao ponto da cópia e retira da base ativa as atividades posteriores.

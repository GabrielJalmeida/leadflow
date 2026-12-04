# LeadFlow — Patch 03

## Aplicação no Windows

1. Feche o LeadFlow. Guarde uma cópia do SQLite e dos arquivos que serão substituídos. A atualização cria a tabela de propostas ao abrir a base e preserva as tabelas existentes.
2. Extraia o ZIP na pasta que contém `pyproject.toml`, sobre o Patch 02. Preserve a estrutura de pastas.
3. Rode os comandos abaixo no CMD. Pressione uma tecla depois do build antes de iniciar o app.

```cmd
scripts\build-desktop.bat
scripts\start-desktop.bat
```

## Prompts e preenchimento na IA

Os botões carregam as preferências salvas antes da abertura. A prévia em Configurações usa uma empresa fictícia e identifica variáveis desconhecidas. O segmento nas buscas novas vem da pesquisa que gerou o lead. As propostas antigas do navegador são recuperadas ao abrir o lead com o mesmo perfil e endereço. Clique em **Salvar** para guardá-las no SQLite. A cópia comercial continua excluindo as observações internas.

O endereço do WhatsApp aceita a saudação no link. Para preencher o campo de uma IA em outra origem, instale a extensão opcional no mesmo perfil do navegador usado pelo LeadFlow.

1. Abra `chrome://extensions` no Chrome ou `edge://extensions` no Edge.
2. Ative **Modo do desenvolvedor** e selecione **Carregar sem compactação**.
3. Escolha a pasta `browser-extension` que veio no ZIP e recarregue o LeadFlow.
4. Use **Conceito / copy**, **Gerar imagens**, **Protótipo de site** ou **Preparar com IA**. Revise o rascunho na ferramenta e envie quando estiver pronto.

A extensão escuta as portas locais 8765 e 5173. Ela abre uma nova aba do serviço escolhido e tenta preencher um campo reconhecido e vazio. Se houver tela de login, campo ocupado ou mudança na página do provedor, use a cópia disponível. Sem a extensão, o LeadFlow copia o prompt, abre a IA e informa que você pode colar com **Ctrl+V**. Se a cópia for bloqueada, o texto aparece no LeadFlow para seleção manual.

[Instalação local no Chrome](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world) · [Instalação local no Edge](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading)

## Pipeline

As etapas ficam na parte superior e funcionam como filtros. A lista começa com oportunidades em andamento, com retornos atrasados e do dia primeiro. Ganhos e Perdidos podem ser abertos por seus botões ou pelo seletor. Cada oportunidade abre o mesmo painel de detalhes. A etapa também pode ser alterada na lista. A busca aceita empresa ou cidade, e o filtro de próxima ação permite ver retornos urgentes ou sem data.

A visão por etapas com lista e filtros usa como referência HubSpot e Pipedrive. A ordenação por atividade vem do Pipedrive. A visão resumida por etapa também aparece na documentação do Salesforce.

[HubSpot](https://knowledge.hubspot.com/records/manage-records-in-board-view) · [Pipedrive — atividades](https://support.pipedrive.com/en/article/how-are-deals-ordered-in-the-pipeline-view) · [Pipedrive — filtros](https://support.pipedrive.com/en/article/filtering) · [Salesforce](https://help.salesforce.com/s/articleView?id=xcloud.kanban_configuration.htm&language=en_US&type=5)

## Verificação

- 221 testes Python aprovados e build TypeScript/Vite concluído.
- Fluxo integrado no Chromium com SQLite isolado e dados fictícios. Verificados seletor com teclado e texto livre, prompt de Configurações, saudação no WhatsApp, recuperação de rascunho e persistência em outro perfil, e Pipeline entre 390 e 1920 px de largura.
- O código da extensão preencheu compositores de teste no Chromium em dois formatos, caixa de texto e editor rico. O transporte do navegador foi simulado nesse teste. A execução integral da extensão no navegador e as páginas autenticadas dos provedores ainda precisam de validação no Windows.
- Por segurança de atualização, o SQLite rejeita gravação conflitante de proposta por janelas com versões diferentes. Se aparecer conflito, copie suas alterações antes de reabrir a proposta.

## Reversão

Restaure os arquivos tocados pelo ZIP com o backup do Patch 02, remova as adições do Patch 03 e recompile. Desative a extensão na tela de extensões se for reverter. A tabela nova pode permanecer na base para reaproveitar propostas ao voltar à versão atual. Use o backup anterior se for necessário reverter também os dados, guardando antes uma cópia da base atual.

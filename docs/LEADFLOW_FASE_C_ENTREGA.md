# LeadFlow — Fase C

A Fase C reúne o assistente de primeiro uso, as credenciais locais, o diagnóstico e a recuperação do SQLite. O pacote deve ser extraído sobre a **Fase B completa**.

## Atualizar no Windows

1. Encerre o LeadFlow com **Ctrl+C**. Guarde uma cópia do banco que você usa e dos arquivos da instalação atual antes de extrair o ZIP.
2. Extraia o ZIP na pasta que contém `pyproject.toml`, mantendo a estrutura das pastas.
3. No CMD, a partir dessa pasta, compile a interface e inicie o aplicativo na sequência.

```cmd
scripts\build-desktop.bat
scripts\start-desktop.bat
```

No navegador, abra **Instalação e backup**. O assistente aparece automaticamente no primeiro uso do modo integrado quando ainda não há uma chave de pesquisa. Uma instalação que já tem chaves e um banco ativo pode seguir usando os dados e as integrações existentes.

```cmd
scripts\start-desktop.bat --diagnose
```

O diagnóstico verifica o Python utilizado, dependências, frontend compilado, porta, caminhos e presença das chaves, sem iniciar o servidor. Se a porta padrão estiver ocupada, encerre a instância anterior ou use `scripts\start-desktop.bat --port 8766`.

## Chaves e uso da pesquisa

- O LeadFlow usa suas próprias chaves de API (BYOK). Cada provedor tem ações de edição, remoção e teste de conexão conforme a origem da chave. Para descobrir empresas, configure Tavily, Brave ou Outscraper. O Gemini habilita a investigação e os recursos de IA.
- O Windows protege as chaves novas com DPAPI, vinculada à conta que as gravou. Uma variável de ambiente tem prioridade sobre o cofre, seguida pelo `.env`. O `.env` existente permanece em uso enquanto for a fonte da chave.
- O cofre pode ser preservado para recuperação quando não puder ser lido. Nesse caso, recadastre as chaves na conta que usará o LeadFlow. A cópia do banco contém os dados comerciais e fica separada das credenciais.
- Os testes de conexão são individuais e acionados pelo operador. O teste do Brave pode consumir uma consulta.
- Você pode escolher um provedor padrão e salvar tetos por execução para chamadas de busca externa e de IA. Esses tetos também valem quando a busca tenta completar a quantidade de empresas solicitada.

## Dados e recuperação

O modo integrado usa `%LOCALAPPDATA%\LeadFlow` para o estado local no Windows. Uma instalação nova usa o SQLite em `data\leadflow.sqlite3`. O painel informa o caminho realmente ativo, inclusive para instalações com `leadflow.db` legado ou caminho configurado no `.env`. A variável de processo `LEADFLOW_DB` é uma substituição explícita. Você pode criar backups com ela, mas precisa iniciar sem essa variável para mudar o banco pelo assistente.

| Operação | Como usar |
| --- | --- |
| Criar uma cópia com o app aberto | Em **Dados e backup**, clique em **Criar backup agora**. O LeadFlow verifica a cópia e mostra seu caminho. |
| Mudar o banco de pasta | Escolha **Copiar o banco ativo para outra pasta**, informe o caminho absoluto e agende. A base anterior permanece no local de origem. |
| Restaurar uma cópia | Escolha **Restaurar um backup em uma nova base** e selecione um backup recente ou cole seu caminho absoluto. |
| Aplicar a mudança agendada | Encerre o CMD com **Ctrl+C** e execute novamente `scripts\start-desktop.bat`. Confira o caminho ativo em **Dados e backup**. |

Se o banco selecionado estiver indisponível, o painel de recuperação continua acessível. Ao encontrar um esquema SQLite antigo, o modo integrado gera uma cópia pré-migração antes de atualizá-lo. Guarde backups importantes fora do computador. Para voltar à Fase B, feche o aplicativo, reponha os arquivos da instalação anterior e aponte essa versão para a base anterior ou para uma cópia compatível. As chaves novas no cofre precisam ser fornecidas pelo mecanismo de configuração daquela versão se você voltar a usá-la.

## Validação

- Build de produção do frontend e suíte Python, com 231 testes aprovados e um teste de DPAPI nativo reservado para Windows.
- Testes automatizados de cópia com SQLite em WAL, preservação da base anterior, validação de origem, proteção das respostas de credenciais e limites de execução.
- Primeiro uso e recuperação testados no Chromium em Linux, com reinícios reais do servidor, caminhos com espaços e acentos, restauração de banco indisponível, backup antes de migração e bloqueio de instância duplicada.
- O teste de DPAPI nativo e o lançamento pelo CMD exigem validação no Windows. O executável e o teste em uma instalação limpa de Windows pertencem à Fase D.

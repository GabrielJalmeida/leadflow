# LeadFlow — Fase D

A distribuição é portátil para Windows x64. O pacote gerado contém `LeadFlow.exe` e a pasta `_internal`, com Python, API e interface React compilada. O usuário final extrai o pacote e abre o executável. A geração exige Windows, Python 3.12 x64 e Node.js 22 LTS.

## Gerar no Windows

1. Aplique a entrega sobre a Fase C. Mantenha a estrutura das pastas ao extrair o ZIP. O arquivo de automação fica em `.github/workflows/windows-release.yml`.
2. Com Python 3.12 x64 e Node.js 22 instalados, abra o CMD na pasta que contém `pyproject.toml` e execute:

```cmd
scripts\build-windows.bat
```

O comando instala as dependências de build em um ambiente próprio, compila o frontend com o lockfile, gera a distribuição, roda o teste no executável e arquiva o resultado em `dist\windows\LeadFlow-0.2.0a1-windows-x64.zip`. O SHA-256 fica ao lado. Aguarde a confirmação de sucesso no CMD.

Para gerar no GitHub, inclua os arquivos da Fase D na branch padrão e execute o workflow **LeadFlow Windows x64** em **Actions**. O job compila e roda os testes de origem e do executável em Windows Server 2022. Após sucesso, o artefato **LeadFlow-windows-x64** contém o ZIP portátil e seu SHA-256. Deixe o campo de tag vazio para baixar apenas o artefato. Para publicar a pré-release com o ZIP e seu SHA-256, informe uma nova tag de desktop, por exemplo `v0.2.0-alpha.1-desktop`. Use uma tag inédita para o commit executado.

## Usar e atualizar

1. Extraia o ZIP portátil e mantenha junto de `LeadFlow.exe` a pasta `_internal`. Abra o executável para iniciar a API e o navegador. Para encerrar, pressione **Ctrl+C** na janela do LeadFlow.
2. Quando vier da versão em código, crie um backup antes de fechar a instalação anterior. Confira o banco ativo em **Instalação e backup** no executável. Se estava na pasta do projeto ou apontado pelo `.env`, restaure a cópia pelo assistente e reinicie. O executável usa as preferências, o SQLite gerenciado e o cofre da mesma conta quando já estiverem em `%LOCALAPPDATA%\LeadFlow`.
3. Cadastre no painel as chaves que só existiam no `.env` do projeto. Um backup SQLite inclui os dados comerciais. O cofre continua vinculado à conta do Windows.
4. Para atualizar, extraia a nova versão em outra pasta e confira os dados antes de remover a anterior. Para voltar ao pacote anterior, feche o atual e abra a versão anterior, desde que ela suporte a estrutura do banco ativo. Se precisar voltar a uma estrutura antiga, use o backup feito antes de atualizar.

`LeadFlow.exe --diagnose` verifica a instalação. Use `LeadFlow.exe --port 8766` se a porta padrão 8765 estiver ocupada. Excluir a pasta extraída preserva a pasta de dados do usuário.

O executável portátil usa o navegador padrão para a interface e inclui a auditoria técnica de sites. Os recursos de auditoria com Chromium e Playwright continuam disponíveis na versão em código, na qual a dependência e o navegador podem ser instalados separadamente.

## Verificação da distribuição

- O empacotador confere o cabeçalho Windows x64, a presença do runtime Python e os recursos locais do frontend. Também rejeita bancos, cofres, arquivos de ambiente e material de chave privada no pacote.
- O teste automatizado inicia duas cópias sucessivas do executável em pastas com espaços e acentos. Verifica os recursos da interface, primeiro uso, falta de credenciais, bloqueio de origem e porta, preservação do cofre DPAPI no Windows, migração entre pastas de aplicativo e restauração de backup. O processo do aplicativo recebe um `PATH` sem Python e Node. No runner não interativo Windows, os reinícios do teste simulam o encerramento do processo.
- A entrega inicial foi verificada com o build do frontend, a suíte Python e uma versão congelada equivalente em Linux. Gabriel confirmou que gerou e abriu o executável no seu Windows em 04/12/2026. A verificação em Windows limpo e a publicação de um asset na Release devem ser confirmadas separadamente.
- Na validação em Windows 10/11 limpo, use uma conta padrão e uma máquina sem Python ou Node. Confira abertura por duplo clique, primeiro uso, encerramento por Ctrl+C, diagnóstico, restauração de um backup de teste e preservação dos dados ao trocar a pasta da aplicação. A assinatura do executável deve ser avaliada antes de distribuição pública.

# LeadFlow — Entrega consolidada da Fase B

Base de aplicação: instalação com o Patch 04 já aplicado. Esta entrega fecha o fluxo comercial da fase em um único pacote.

## O que foi entregue

- **Revisão de leads.** A fila indica quais verificações ainda merecem atenção, dá acesso às fontes e separa pendentes de revisados. A revisão manual registra anotações e permite sinalizar que faltam evidências. A classificação automática continua visível ao lado dessa revisão.
- **Desfazer arquivamento.** O aviso depois de ignorar ou esconder permite desfazer imediatamente. Também é possível reabrir o cadastro pela biblioteca e usar **Restaurar etapa anterior**. Se o lead estava na fila, o item retorna com sua mensagem e o estado anterior. Alterações posteriores invalidam uma ação antiga de desfazer. Leads arquivados em versões anteriores oferecem a opção **Restaurar para novos** quando sua etapa anterior não foi registrada.
- **Hoje.** Reúne retornos atrasados, retornos do dia, propostas aguardando resposta e oportunidades sem próximo passo. Cada lead aparece uma vez na seção prioritária. A partir da lista é possível abrir o histórico, reagendar o retorno ou acessar a proposta.
- **Briefing e prévia.** O painel do lead guarda objetivo, escopo e link da demonstração. Você pode copiar o briefing ou usá-lo na ferramenta de prototipação configurada. O conteúdo do briefing, o rascunho de proposta e as notas comerciais permanecem vinculados ao lead no SQLite.
- **Modelos e integrações.** Ao alterar um texto salvo, o LeadFlow guarda a versão anterior dos modelos. É possível carregar um dos últimos 20 registros exibidos no editor, conferir e salvar. Configurações mostra quais chaves de pesquisa foram detectadas sem exibir seus valores.

Os botões de envio continuam pedindo ação explícita do operador no canal externo. No histórico, **Contato enviado** e **Proposta enviada** registram confirmações manuais.

## Usar o fluxo

1. Em **Descobrir**, busque empresas. Em **Revisão de leads**, abra a empresa e confira os sinais e as fontes disponíveis.
2. Registre sua revisão e aceite o lead quando decidir trabalhar a oportunidade. Se esconder ou ignorar por engano, use **Desfazer**.
3. Acesse **Hoje** para conferir pendências e marcar ou reagendar um retorno.
4. No painel da empresa, use os atalhos **Briefing e prévia**, **Proposta** e **Follow-up**. Cole em **Link da prévia** o endereço da demonstração criada na ferramenta escolhida e salve.

## Aplicar no Windows

1. Feche o LeadFlow e copie seu SQLite para backup. Guarde também cópia dos arquivos que o pacote substitui.
2. Extraia o ZIP na pasta que contém `pyproject.toml`, sobre a instalação com o Patch 04. Preserve as pastas do ZIP.
3. No CMD, execute os comandos abaixo. Pressione uma tecla depois que o build concluir e rode o segundo comando.

```cmd
scripts\build-desktop.bat
scripts\start-desktop.bat
```

O SQLite ganha quatro tabelas na primeira abertura. A atualização é aditiva e reaproveita o banco e as configurações existentes. As mudanças usam as dependências que o projeto já instala. As chaves existentes são reutilizadas.

## Verificação e limites

- 226 testes Python aprovados, incluindo abertura de base da versão anterior, restauração da fila após reinício, conflito de restauração e edição, briefing por lead e histórico de modelos.
- Build TypeScript e Vite aprovado.
- Fluxo completo verificado no Chromium, com React, API, motor de pesquisa, uma fonte fictícia e SQLite temporário. O cenário passou por descoberta, fila de revisão, desfazer, reagendamento, anotação, briefing, link da prévia, proposta, restauração de modelo e recarga.
- As novas listas foram verificadas em 390, 768 e 1366 px. O benchmark de campo permanece em espera. A aplicação do pacote no Windows é a verificação da instalação do operador.

Para reverter o código, restaure os arquivos substituídos a partir da instalação com Patch 04 e recompile. Caso precise reverter os dados, guarde antes uma cópia do banco atual. Restaurar a cópia anterior também descarta da base ativa os registros feitos depois dela.

A próxima fase prevista trata do primeiro uso no Windows, diagnóstico e proteção dos dados. A geração e validação do executável pertencem à fase de distribuição.

# LeadFlow — C0 e C1: estabilização da Alpha
20/12/2026 · candidata 0.2.0a10 · SQLite 28

## Escopo e origem
Base estável: v14.12 / 0.2.0a9, commit `745f53a9ea10bca6733b4c512275c02c2b0ed612`. Base da candidata: branch de calibração visual, commit `0b2908055946dad86e52f7d61565f951cc5808e3`. A branch main não é alterada. Mantêm-se as 20 pranchas autorais públicas e as skills de Produção/Qualidade desse commit. Foram conferidos os hashes dos arquivos de código e testes alterados antes da edição. O ensaio local usou uma cópia isolada do ZIP v14.12 com os arquivos públicos de referência substituídos e verificados; a validação da árvore Git exata cabe também ao CI da candidata.

Objetivo: concluir a engenharia de C0 e C1, sem ampliar o escopo comercial, nem modificar interface, arquitetura, canais, credenciais ou regras de autorização. A versão foi identificada como 0.2.0a10 para distinguir o patch da instalação anterior; continua Alpha. Nenhuma migração nova, nem reset da base.

## C0 — base, dados e publicação legada
1. Uma seleção de banco explícita não pode ser substituída por um banco legado escolhido pela data de edição (inclusive quando a seleção está temporariamente indisponível). Detecção legada somente na primeira instalação sem base escolhida.
2. Criação de backup SQLite consistente e restauração em cópia, inclusive com WAL, foram exercitadas. Troca/restauração de base deixa agência pausada para evitar trabalho herdado sem confirmação. O backup não é modificado na operação Restaurar; Selecionar uma base existente deixa a base escolhida pausada. Uma atualização mantendo o mesmo banco não altera esse estado.
3. A01: o aceite especial de uma oferta antiga encaminha para fechamento humano e rascunho privado, preservando o registro e emitindo alerta de compra. O coordenador não inicia nem prossegue a publicação final legada. Registros em prepared/created/checking/working/uncertain ficam em estado incerto para conciliação explícita, com IDs de hospedagem, artefato e histórico conservados. O agente não apaga sites remotos nem presume que foram ou não publicados. Prévia Netlify aprovada continua independente. Sem cobrança ou compra de serviço.
4. Fechamentos reais já com prévia também emitem alerta persistente por texto ou áudio transcrito. Não há mudança na oferta comercial registrada.

## C1 — pesquisa e runtime
- Deduplicação na triagem também considera números vinculados ao conector local (incluindo testes) e histórico de pessoas já contatadas, mesmo sob outra chave de negócio. Mantém a fila persistida, evidências e os descartes.
- As exigências de identidade e ausência investigada do site não foram relaxadas. Número de celular inferido é rota provável, não prova de uma conta WhatsApp existente nem autorização; a verificação e o requisito de autorização permanecem.
- As três missões sintéticas passaram pelo coordenador, persistência, avaliação e fila. O provedor foi simulado; nomes e contatos dos testes são fictícios. A meta é uma intenção de busca, não garantia de mercado.
- A pausa persistiu após reabrir o banco; ciclo salvo foi avaliado após a retomada sem repetição de pesquisa. O lifecycle do FastAPI executou o coordenador sem navegador, marcou busca anterior interrompida e parou o worker ao encerrar. Falha do provedor e cota esgotada foram registradas sem repetição automática.

| Missão simulada | Meta | Qualificados enfileirados | Resultado |
|---|---:|---:|---|
| Oficinas mecânicas, Fortaleza/CE | 10 | 10 | Meta atingida |
| Confeitarias, Recife/PE | 10 | 10 | Meta atingida |
| Barbearias, Belém/PA | 10 | 6 | Parcial; número vinculado, site existente, identidade incerta e ausência de rota |
| Total | 30 | 26 | Números únicos; nenhuma mensagem enviada |

Cota reservada no cenário: 90 chamadas de busca (30 por missão). Uma quarta missão excedente foi bloqueada antes de chamar o provedor. A quantidade não é consumo real de API. Uma falha de rede separada encerrou a missão com motivo e não correu novamente.

## Evidência dos casos de aceitação
S = ensaio simulado/isolado; W = Windows do operador; P = piloto autorizado.
| ID | S | W/P |
|---|---|---|
| T01 — dados, backup e atualização | OK: seleção, WAL/restauração, limites preservados, pausa da cópia, cofre simulado | Pendente: DPAPI nativo, versão/DB e sessão real |
| T02 — servidor sem painel | OK: lifespan FastAPI com worker real e provedor simulado; recuperação e encerramento | Pendente: Windows, WhatsApp ativo e processo local |
| T03 — pausa, reinício, falha | OK: pausa persistente, cota, replay impedido e testes existentes do conector | Pendente: desconexão/reconexão reais |
| T04 — comandos naturais | OK: testes existentes dos exemplos de Fortaleza/CE | Pendente: comando real e provedor |
| T05 — triagem | OK: 3 missões sintéticas e avaliação persistida | Pendente: verificar amostra de evidências e rotas reais |
| T06 — exclusão e deduplicação | OK: histórico, número vinculado, site e identidade/contato ausentes | Pendente: diversidade dos dados reais |
| T07 — parcial/falha | OK: parcial, cota excedida, falha e nenhuma repetição | Pendente: quotas e diagnóstico da conta real |
| A01 — publicação legada | OK: aceite + cinco estados legados, sem POST nem verificação remota | Se houver legado real, conferir o estado remoto com o operador |

## Execução local
- Python 3.12: 386 aprovados, 1 ignorado (DPAPI nativo), 5 subtestes aprovados. Zero falhas; dois avisos de depreciação.
- Node: 14 aprovados, 1 ignorado (renderização com navegador real indisponível); zero falhas.
- TypeScript/Vite: build concluído. Aviso de chunks acima de 500 kB já esperado pela sala 3D; não foi alterado nesta etapa.
- Smoke UI no Chromium local: tentativa bloqueada porque o lançador Chromium disponível não possui o binário /usr/lib/chromium/chromium. Não é aprovação nem prova de regressão da interface; CI Linux fará nova tentativa.
- Wheel Python 0.2.0a10 produzido com sucesso (setuptools advertiu sobre diretórios de dados de pacote).
- Sem sessão real de WhatsApp, Tavily, Gemini ou publicação Netlify. Não houve gastos nos provedores. DPAPI nativo e executável Windows não homologados nesta máquina.

## Roteiro único de validação no Windows — sem reconfigurar tudo
1. Na versão atual, pause os agentes e abra Instalação e backup → Dados e backup. Anote versão, caminho da base ativa, contagem de leads, oferta, limite diário e status dos provedores/canal. Nunca envie tokens, perfil QR ou senhas. Crie backup SQLite no próprio programa.
2. Feche o LeadFlow; preserve o diretório de dados local no mesmo computador e usuário Windows. Cofre DPAPI e sessão ficam no perfil, não estão incluídos na distribuição. Não apague a pasta de dados nem revogue a sessão. Se usava um .env particular, mantenha-o somente no seu PC; não envie ao repositório.
3. Instale/abra a candidata em pasta nova usando o mesmo usuário Windows, sem alterar a base escolhida. Verifique a base, configurações, histórico e canal antes de retomar. Não rode duas instâncias ao mesmo tempo.
4. Ensaiar a restauração em cópia (não sobre o banco original); reabrir e conferir dados/configurações, desistir da cópia e selecionar a base original quando apropriado. O backup original não deve ser sobrescrito. Retomar somente após confirmar a base correta e os envios pendentes. Se for necessário rollback, encerrar a candidata e executar a versão anterior no mesmo perfil. Não reutilizar bases com versões de esquema superiores a 28.
5. Fazer três missões com objetivo de 10 candidatos: oficinas em Fortaleza/CE, confeitarias em Recife/PE, barbearias em Belém/PA. Segmentos são cenários de validação, não ranking de mercado. Não liberar contatos sem autorização. Verificar distribuição de candidatos e motivos; amostrar os leads efetivos para confirmar empresa, cidade, evidência de site e canal. Reduzir chamadas se a conta atingir a cota. Não inventar dados para atingir a meta.
6. Fechar apenas a aba e observar o servidor/coordenador; reabrir, pausar/retomar e verificar estados. Não encerrar perfis como método de teste. Testar conexão própria e confirmar que o sistema não perdeu histórico. Registrar eventual erro com segredo suprimido.

## Decisão de gate
C0 e C1: engenharia e ensaios locais concluídos, validação Windows/contas reais ainda pendente. Não promover para Beta, não declarar conexão ao WhatsApp real validada nesta rodada. Oferta/cotas/canal efetivos do operador ficam como verificação do ambiente real, sem impor novos valores. C2 (atendimento a novas entradas), C3 (calibração estética real), C4 (piloto), C5 (release) continuam separados. 

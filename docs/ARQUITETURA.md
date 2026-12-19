# LeadFlow v11 · operação local

A aplicação FastAPI atende a interface React no loopback. O acesso ao arquivo SQLite, aos provedores e ao cofre permanece no Python. A projeção do escritório consulta o estado de buscas, tarefas, atendimento e produção, sem depender da animação.

## Fluxo

1. O diretor reserva cotas e agenda ciclos. A busca manual avançada mantém os recursos de auditoria e também tenta salvar a avaliação comercial no fim da execução.
2. Nas novas buscas do piloto, auto_queue começa habilitado na interface. Missões antigas sem o campo continuam com a opção desligada. A nota mínima inicial é 20. Identidade compatível, rota de WhatsApp e, se exigida, evidência de ausência de site compõem a decisão. O resultado inclui a explicação. Uma oportunidade incerta permanece fora da fila automática.
3. A gravação de candidatos, fila e encerramento do ciclo ocorre numa transação. A fila automática não cria revisão humana, aceite ou autorização. O sistema verifica a evidência atual ao preparar o contato e respeita pareceres já salvos. A checagem é comercial e não certifica que o telefone usa WhatsApp.
4. O operador abre o contato e confirma o envio. O vínculo usa o número configurado, destinatário e chave do lead. O webhook validado por assinatura registra eventos e descarta mensagens repetidas. A fila de saída separa resposta, panfleto, envio incerto e falha. O agente escolhe entre regras ou ações por Gemini e transfere exceções.
5. O interesse pode iniciar uma prévia local em busca autorizada. O gestor confere peças, preço, aceite, pagamento e publicação. A pausa de equipe vive em app_settings. Não altera o estado individual das buscas nem reativa automaticamente conversas pausadas.

## Integração

O operador reaproveita o cliente da Graph API. A descoberta faz consultas limitadas a cinco negócios e oito contas com até cem números por conta. É possível indicar uma conta diretamente. A preparação confere número, vínculo e prova da chave antes de persistir no Windows. O destino da inscrição precisa coincidir com o túnel ativo. O painel distingue acesso, desafio, inscrição e mensagem recebida nesta sessão. A API local mantém a configuração manual para quem usa endpoint permanente.

A conexão de um número ainda exclusivo do celular depende de elegibilidade e do cadastro externo. Não há robô com acesso à senha do usuário. A v11 não automatiza o navegador nem oferece entrada universal por QR.

## Mapeamento de dados

| Estado armazenado | Grupo visual |
|---|---|
| new | Triagem automática |
| accepted, queued | Aceito |
| contacted, awaiting_response, responded, negotiating | Em conversa |
| proposal_sent | Proposta |
| won | Ganho |
| lost | Perdido |
| ignored, hidden | Arquivado |

Os detalhes de etapa continuam editáveis no Core. Avançar um cartão altera o estágio no CRM. Não comprova uma resposta, aceite, pagamento ou entrega. O relatório de atividade e os dados de pedidos são independentes.

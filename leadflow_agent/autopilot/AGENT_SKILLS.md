# Skills operacionais dos agentes — LeadFlow v14.9

Adaptação autoral, não instalação cega de plugins de terceiros. As instruções
executáveis estão em `agency_skills.py` e são apoiadas por regras determinísticas,
briefing estruturado, validações e testes.

| Agente | Método aplicado | Onde |
|---|---|---|
| Direção | interpretação estruturada da missão; limites e evidências | mission_command.py / director.py |
| Pesquisa | consultas complementares por ramo e canal; orçamento preservado | agent.py / agency_skills.py |
| Análise | priorizar candidatos elegíveis, relevância e score antes da fila; nenhuma autorização inferida | director.py |
| Comercial | histórico, memória de ramo/produtos/diferencial; respostas naturais e ação validada; handoff persistente | local_sales.py / sales_brief.py / wa_agent.py |
| Produção | direção visual por ramo, fotos ilustrativas, conteúdo comprovado e layout responsivo | site_delivery.py / managed_sites.py |
| Integração | diagnosticar transcrição / geração / entrega, alertar falhas e não repetir envio incerto | local_voice.py / local_queue.py / attention.py |

## Referências consultadas

- Anthropic, [Frontend Design](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md): identidade visual deliberada e não genérica.
- Anthropic, [Draft Response](https://github.com/anthropics/knowledge-work-plugins/blob/main/customer-support/skills/draft-response/SKILL.md): tom adequado, resolução e escalonamento.
- Vercel, [Web Design Guidelines](https://github.com/vercel-labs/agent-skills/blob/main/skills/web-design-guidelines/SKILL.md): acessibilidade, responsividade, interação.
- NextLevelBuilder, [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill): seleção de padrão visual por tipo de negócio.
- Anthropic, [Building effective agents](https://www.anthropic.com/research/building-effective-agents): workflows verificáveis, avaliação e iteração.
- OpenAI, [A practical guide to building agents](https://openai.com/business/guides-and-resources/a-practical-guide-to-building-agents/): ações delimitadas e intervenção quando necessária.

As skills são integradas ao fluxo existente, não agentes independentes externos.
O comercial usa Gemini quando configurado, dentro da cota; ações, termos e
autorizações continuam controlados pelo sistema. O fallback offline é
contextual e não depende de prompts exatos. As imagens são geradas para os
perfis iniciais, não retratos das empresas. Um perfil ainda não mapeado recebe
layout profissional genérico; design totalmente sob medida não é garantido.

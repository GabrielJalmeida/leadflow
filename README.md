# LeadFlow

LeadFlow é um aplicativo local de prospecção B2B para freelancers e agências digitais. Ele busca empresas, reúne evidências sobre oportunidades de venda de sites e acompanha contato, follow-up, briefing e proposta.

**Versão:** `0.2.0a1` (alpha). **Estado:** executável Windows x64 confirmado pelo proprietário na sua instalação. O desenvolvimento do agente comercial começa na Fase F. Consulte o [Plano Mestre v4](docs/LEADFLOW_PLANO_MESTRE_v4.md).

## Abrir no Windows

1. Na página de [Releases](https://github.com/GabrielJalmeida/leadflow/releases), procure o ZIP portátil Windows x64. Se o ZIP ainda não estiver publicado, gere-o pelos passos abaixo.
2. Extraia todo o ZIP. Mantenha a pasta `_internal` junto de `LeadFlow.exe` e abra o executável.
3. O painel abre em `http://127.0.0.1:8765`. Use **Instalação e backup** para configurar provedores e conferir a base ativa.

O pacote portátil inclui o runtime. Para **gerar** o ZIP no Windows, instale Python 3.12 x64 e Node.js 22 LTS, abra o CMD na raiz do projeto e execute:

```cmd
scripts\build-windows.bat
```

O ZIP e o SHA-256 são gerados em `dist\windows`. A [automação do GitHub](.github/workflows/windows-release.yml) é outra forma de empacotar. Veja o [guia de distribuição](docs/LEADFLOW_FASE_D_WINDOWS.md) para backup, atualização e diagnóstico.

## Usar no dia a dia

| Etapa | Onde trabalhar |
| --- | --- |
| Pesquisa | Em **Descobrir**, selecione segmento e região. Use descoberta livre ou qualificação com filtros. |
| Revisão | Confira evidências, identidade, site e canais. Registre a análise e aceite ou arquive a oportunidade. |
| Acompanhamento | Use **Hoje**, o Pipeline e o histórico para registrar contatos e próximos passos. |
| Proposta | Salve briefing, rascunho e link de prévia no lead. Use os modelos personalizados para preparar conteúdo comercial. |

LeadFlow utiliza suas próprias chaves de API (BYOK). Tavily, Brave e Outscraper atendem à descoberta conforme a configuração. Gemini habilita recursos de IA. Os atalhos de WhatsApp preparam a mensagem para revisão e envio pelo operador. Para preencher prompts automaticamente nas IAs suportadas, carregue a [extensão opcional](docs/LEADFLOW_PATCH_03_PIPELINE_PROMPTS.md#prompts-e-preenchimento-na-ia).

## Desenvolver pelo código

Requer Python 3.11+ e uma versão de Node compatível com o Vite, recomendada a linha 22 LTS. Na raiz, instale a API e as dependências do frontend.

```cmd
python -m pip install -e ".[api]"
npm --prefix frontend ci
```

No Windows, rode `scripts\build-desktop.bat` e depois `scripts\start-desktop.bat` para o modo integrado. Para desenvolvimento, rode `python -m leadflow_agent api` na raiz e `npm --prefix frontend run dev` em outro terminal. O Vite atende na porta 5173 e a API na 8765. Para auditoria de navegador no ambiente de desenvolvimento, use o extra `.[browser]` e instale o Chromium do Playwright.

## Dados e repositório

A instalação gerenciada usa `%LOCALAPPDATA%\LeadFlow` no Windows. Se você veio da versão pelo código, use **Instalação e backup** para verificar o SQLite ativo e restaurar a cópia da sua base, se necessário. As chaves existentes no cofre do usuário são reaproveitadas. Chaves que estavam somente no `.env` da versão pelo código podem ser cadastradas pelo painel do executável.

Publique o ZIP portátil como asset de uma Release. Mantenha no repositório o código e os arquivos reproduzíveis. Bancos, backups, credenciais, dados de leads, caches e builds ficam fora do histórico Git.

- [Plano Mestre v4](docs/LEADFLOW_PLANO_MESTRE_v4.md)
- [Arquitetura](docs/ARCHITECTURE.md) e [API local](docs/LOCAL_API.md)
- [Instalação e backup](docs/LEADFLOW_FASE_C_ENTREGA.md)
- [Changelog](CHANGELOG.md) e [licença MIT](LICENSE)

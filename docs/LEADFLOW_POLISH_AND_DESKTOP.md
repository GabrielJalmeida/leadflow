# LeadFlow — Slate Studio / revisão de produto

Patch incremental, 03/12/2026. Não é uma release validada do projeto inteiro.

## Aplicação em uma instalação existente

1. Encerre API e Vite. Na raiz do seu clone, confira `git status`. Preserve as alterações locais existentes e faça uma cópia do banco SQLite (incluindo WAL/SHM se existirem), e do `.env` em local privado. Não envie secrets para o Git.
2. Extraia o ZIP e mescle suas cinco pastas (`frontend`, `leadflow_agent`, `scripts`, `tests`, `docs`) na raiz que contém `pyproject.toml`. Aceite substituir os arquivos correspondentes, não apague as pastas originais. Revise `git diff` e `git status`.
3. Use o procedimento de inicialização original. É necessário reiniciar o Vite para carregar o proxy alterado. O pacote e os lockfiles não foram modificados; não há dependências novas.
4. Na pasta `frontend`, execute `npm run build` para verificar tipos e build conforme o script existente. Na raiz, com o Python do ambiente original, execute `python -m unittest discover -s tests -v`. Faça uma busca real e confira os fluxos antes de consolidar o patch em Git.

## Modo integrado experimental (Windows)

- Execute `scripts\build-desktop.bat` uma vez, e novamente após alterações no frontend. Usa as dependências já instaladas.
- Encerre a API antiga para liberar a porta 8765.
- Execute `scripts\start-desktop.bat`. A API serve o frontend compilado em `http://127.0.0.1:8765/`, abrindo o navegador após o health check. Não precisa iniciar o Vite separadamente. Ctrl+C encerra o processo. A configuração `.env` e o banco continuam sendo os existentes.
- Alternativa: `python -m leadflow_agent.desktop --port 8766` usando o ambiente Python original.
- O launcher tenta `.venv` na raiz; se o ambiente estiver em outro lugar, ative-o no terminal e use o comando Python acima.
- Se o build ou o modo integrado falhar, use o fluxo original. Ainda não é um executável Windows, não é um instalador e não elimina as dependências atuais.

## Decisões de design

Identidade Slate Studio: superfícies grafite azuladas, acento periwinkle, contraste mais claro, bordas suaves, transparência controlada (não aplicada onde compromete legibilidade), menos sombras luminosas, tipografia nativa do sistema, hierarquia e estados consistentes. Preservar a densidade de um instrumento de trabalho B2B, sem transformar a tabela em uma galeria. Avatares determinísticos das empresas, pictogramas locais, monogramas de providers e ferramentas. São representações gráficas, **não logos oficiais nem fotos verificadas das empresas**; nenhum download de imagem ou fonte em tempo de execução.

Referências pesquisadas: Impeccable (https://github.com/pbakaus/impeccable), frontend-design (https://github.com/anthropics/skills/tree/main/skills/frontend-design), Fluent 2 (https://fluent2.microsoft.design/), WCAG 2.2 (https://www.w3.org/TR/WCAG22/). As referências orientaram decisões; não constituem certificação de acessibilidade nem instalação dessas skills.

## Alterações funcionais

- `main.tsx`: importa CSS complementar que antes não era importado diretamente e carrega preferências comerciais compartilhadas pelo cache de queries, sem exigir visita prévia a Configurações.
- `workspace-theme.css`, `assets/`: sistema visual complementar e ícones SVG locais; mantém CSS existente como base.
- `NavRail.tsx`: navegação organizada e acesso a follow-ups existentes no App.
- `LeadTable.tsx`: avatares, barras de score, seleção parcial e acessibilidade de ordenação e checkbox.
- `SearchPanel.tsx`: modo qualificado/livre explícito, filtros avançados com contador e reset, validação de campos e estados desabilitados.
- `SettingsPanel.tsx`: agrupamento de prompts, estado de sincronização, limites e confirmação de salvamento, cache local defensivo.
- `lib/api.ts` e `vite.config.ts`: API relativa à mesma origem por padrão e proxy Vite (porta 8765), preservando override de ambiente. Evita a dependência de CORS para PUT/DELETE no fluxo padrão. Não relaxa controles da API.
- `desktop.py`, scripts e testes: modo local com servidor único, bind loopback, readiness e tratamento de porta ocupada. FastAPI serve os estáticos sem substituir as rotas existentes. Nenhuma alteração no motor de pesquisa, scoring, orçamento, persistência ou schema SQLite.

## Validação e limites

O ambiente de trabalho não conseguiu baixar o repositório integral nem suas dependências. Os arquivos alterados foram reconstruídos com base na inspeção dos arquivos individuais do GitHub. Foi possível validar sintaxe TS/TSX, parsing CSS/SVG, e executar dois testes isolados do mount FastAPI (com app de teste). Não houve build TypeScript completo, teste da suíte original, execução real do dashboard ou validação visual do React. A versão do código local do usuário pode divergir do GitHub. Não substituir código local personalizado sem revisar o diff.

Checklist local: pesquisa qualificada/livre; filtros e cancelamento; escolha de lead; seleção parcial; pipeline; follow-ups; fila; settings e persistência de prompts após recarregar; links externos; janela 1366x768, 1920x1080 e largura pequena; teclado e contraste; build e testes; modo integrado, reinício e preservação da base.

## Próxima etapa para EXE

1. Confirmar o build integrado e criar E2E de React + API com providers falsos. Testar configurações, ciclo do banco e encerramento/reinício. Verificar as restrições da API local antes da distribuição.
2. Criar onboarding de API keys e diagnóstico de providers. Guardar secrets no cofre do sistema operacional; mover dados do usuário para AppData com migração explícita, backup e opção de reversão. Não embutir `.env`, SQLite, dados de leads ou chaves no pacote.
3. Criar launcher empacotável (resolução de recursos e diretórios persistentes independente do cwd) e build PyInstaller onedir no Windows, com frontend compilado incluído. Validar em Windows limpo, depois criar instalador e considerar assinatura. Referências: https://www.pyinstaller.org/ e https://fastapi.tiangolo.com/tutorial/static-files/.
4. Avaliar logos oficiais e fotos com fontes/autorização verificáveis, cache local e fallback. Não usar imagens inventadas como evidência de uma empresa.
5. Antes de agente de vendas, validar leads e primeira venda real. Separar orquestração durável, geração de demonstrações, orçamento, revisão de qualidade e aprovações. Ações externas com permissões mínimas, controle de custos, registros, consentimento e opt-out conforme o canal. Não implementar disparo indiscriminado. A fase comercial não faz parte deste patch.

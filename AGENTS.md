# Lab Manager

Consulte o [CONTRIBUTING.md](CONTRIBUTING.md) para fluxo Git e verificações, [docs/DEPLOY.md](docs/DEPLOY.md) para publicação e [docs/PENDENCIAS.md](docs/PENDENCIAS.md) para problemas conhecidos, conforme a tarefa.

## Escopo e uso de contexto

- Trabalhe no escopo pedido. Comece pelos arquivos e trechos diretamente relacionados e amplie a leitura quando houver uma dependência ou evidência concreta.
- Para uma correção ou alteração, entregue a mudança local e as verificações pertinentes. Faça commit, push, PR e merge conforme o pedido.
- Use as verificações pertinentes à mudança e mantenha a saída dos comandos curta. Repita uma verificação quando o código mudar, o resultado for inconclusivo ou for necessário investigar uma falha.
- Informe o resultado, as verificações e os bloqueios em poucas linhas. Durante tarefas longas, avise quando houver progresso relevante ou decisão pendente.

## Interface

- Antes de criar ou mudar uma tela, consulte a tabela de componentes em [docs/DESIGN_GUIDE.md](docs/DESIGN_GUIDE.md) (seção 10) e reutilize o que existe. O mesmo dado em telas diferentes usa o mesmo componente.

## Branches e commits

- Crie uma branch curta e descritiva a partir da `main` atualizada. Use o prefixo correspondente à mudança, como `feat/`, `fix/`, `docs/` ou `chore/`. Para este projeto, evite `codex/`.
- Faça commits pequenos, com mensagens em português no formato `tipo(escopo): resumo`, por exemplo `fix(tarefas): preserva formatação da descrição`.
- Antes de fazer um commit, confira se o nome e o e-mail configurados no Git correspondem à pessoa que solicitou a operação. Antes de abrir ou mesclar um PR, confira a conta autenticada no GitHub. Se houver dúvida ou divergência, confirme a identidade com essa pessoa antes de prosseguir.

## Validação, PR e merge

- Em correções pequenas, comece pela verificação mais próxima da mudança. Antes de abrir PR, siga as verificações do `CONTRIBUTING.md`. Para mudanças de banco, consulte também a seção de migrations e rode as verificações específicas.
- Faça inspeção visual no navegador, capturas de tela ou comparações por imagem apenas quando a pessoa que solicitou a tarefa pedir. Testes automatizados, checagem de tipos e build seguem o fluxo normal.
- Quando o pedido incluir PR, abra-o para a `main` com título, resumo e verificações em português. Informe o link.
- Quando o merge for solicitado, acompanhe o CI do PR até o resultado. Mescle a revisão aprovada pelo CI e confirme o resultado na `main`. Se o CI falhar, informe o erro ou corrija-o dentro do escopo antes de mesclar.
- O GitHub Pages publica após o CI da `main` passar. Ao acompanhar a publicação, confirme o resultado do deploy no GitHub Actions.

## Limpeza de branches

- Antes de limpar branches, compare as pontas com a `main` remota e confira os PRs abertos. Preserve branches em uso. Branches de PRs abertos ou com commits fora da `main` exigem autorização explícita para exclusão.
- Apresente as candidatas à limpeza e confirme com quem solicitou a operação quais branches locais ou remotas podem ser excluídas.

## Versão e novidades

- A versão é `0.MINOR.PATCH` (beta): suba o número do meio quando um PR entregar funcionalidade nova ou um lote de melhorias e o último em correções. Ao chegar ao fim do beta, a versão passa a `1.0.0`.
- Todo PR com mudança visível ao usuário sobe `version` no `package.json` (e no `package-lock.json`) e acrescenta uma entrada no topo de `NOVIDADES` em `src/lib/novidades.ts`, com a mesma `versao`, o id em data e hora UTC e até 5 itens (título e descrição curtos, em pt/en/es, em `src/i18n/messages/sistema.ts`). O teste `novidades.test.ts` falha se as versões divergirem.
- Correções sem efeito visível não pedem entrada, mas podem subir o último número.

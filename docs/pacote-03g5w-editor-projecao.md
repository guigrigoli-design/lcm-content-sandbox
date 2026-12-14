# 03G.5W — Integração das migrações simuladas com o editor geral

A base da PR nº 76 é `05a16a34c6e23d43d29278b360fabdff1ac6d4e4`. O resguardo está em `backup/2026-12-14-03g5w-projected-editor` e o desenvolvimento em `dev/03g5w-projected-editor`.

## O que muda para o autor

Ao atualizar o painel após uma migração reconciliada, o autor vê os totais de alunos e pesquisadores, a distribuição dos pesquisadores nos três domínios, o número de migrações reconciliadas e o de propostas editoriais desatualizadas. O painel usa o inventário da mesma revisão que alimenta os dois formulários. Os números refletem a projeção local. Uma edição em rascunho ou uma aprovação editorial ainda sem execução não altera os totais.

Em **Minhas propostas**, o autor abre **Iniciação científica** ou **Pesquisadores**. O aluno migrado aparece no segundo catálogo com a função, a fotografia e o domínio conferidos. Alunos remanescentes continuam sem domínio. Alterar um pesquisador cria uma proposta sujeita à revisão independente habitual.

| Momento do ensaio | Alunos | Pesquisadores | Domínio 1 | Domínio 2 | Domínio 3 |
|---|---:|---:|---:|---:|---:|
| Base inicial | 2 | 2 | 1 | 1 | 0 |
| Após a migração de Beta | 1 | 3 | 2 | 1 | 0 |
| Após a migração de Álfa | 0 | 4 | 2 | 2 | 0 |

## Tratamento de versões anteriores

- A central identifica rascunhos, submissões pendentes e correções de versões anteriores dos dois cadastros. O autor pode usar **Consultar versão anterior** em **Minhas propostas** para recuperar o texto em modo de leitura. A versão anterior não aceita edição, envio ou nova decisão.
- Um formulário dos dois catálogos aberto durante a atualização perde a autorização de gravação. O texto continua na tela para cópia até o usuário sair do formulário ou a sessão terminar. Ele deve ser conferido no cadastro atualizado antes de um novo envio.
- O histórico identifica as decisões anteriores e as migrações reconciliadas. A fila de revisão exclui pendências das bases superadas. As demais categorias, inclusive notícias e eventos, mantêm sua revisão original.
- O controlador local solicita o avanço depois da reconciliação, reconstrói a sequência, troca a base e encerra a autorização utilizada. Se a reconstrução falhar depois de gravar a revisão, o processo bloqueia a central até uma recuperação válida. O navegador não pode comandar o avanço.

## Evidências, escopo e retorno à versão anterior

O módulo `tools/admin-center/projected-editor-local.cjs` organiza o acesso por revisão. As mudanças em `central-editorial-local.cjs`, `central-console-local.cjs` e `central-local.js` aplicam as permissões e exibem os indicadores. O processo de testes fica em `tests/integration/central-pg-worker.cjs`.

O [primeiro ensaio no Chromium com PostgreSQL descartável](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49210723469) confirmou a troca de base sem reinício, a recusa de gravação desatualizada, a permanência do texto na tela e a revisão independente da ficha editada. Os 177 testes da cópia local passaram com `node --require ./tests/no-network.cjs --test tests/*.test.cjs`, incluindo dez casos de `tests/projected-editor.test.cjs`. A revisão final amplia o ensaio em `tests/browser/projected-editor-flow.cjs` e `tests/browser/admission-sequence-flow.cjs` para consultar a ficha anterior e processar duas migrações no mesmo processo, com reinício posterior para conferir a recuperação.

Ambiente local de testes com dados fictícios. A atualização exige nova consulta do painel. A reconstrução depende da fila disponível de até 100 submissões e a consulta de versões adicionais aumenta o trabalho por requisição. A coordenação das solicitações abrange um processo da central. Não há sincronização entre instalações independentes. A avaliação em Chromium automatizado não inclui aparelho físico.

Para descartar o ensaio, encerre o processo, remova apenas os bancos temporários e retorne à base da PR nº 76. Se houver integração posterior, faça a reversão por PR. Sem implantação ou alteração de cadastros e contas reais.

# 03G.5Z — Auditoria integrada da central administrativa

**Resultado de 14/12/2026.** O fluxo passou no ensaio isolado com identidades e catálogos sintéticos. A preparação para DEV depende da compatibilização de quatro módulos com a linha institucional. A revisão independente continua em separado. Esta conclusão não autoriza integração nem implantação.

## Escopo e base

A referência institucional é a main de lcm-eceme em `1d04d278528f770bf098d28b4e778600e14f3c6b`. O repositório lcm-content-sandbox tem main em `fe1188dea41866db08af7be0b0d0e63a57c7a0de`. Esta auditoria parte da PR nº 79 em `30cbba0492be7d142feee732d1d2a9b42b50e890`. Resguardo em `backup/2026-12-14-03g5z-integrated-audit` e desenvolvimento em `dev/03g5z-integrated-audit`.

O [mapa de dependências](inventario-03g5z.md) identifica cada base, revisão e execução consultada. A linha consolidada da PR nº 49 até a nº 79 soma 136 commits além da main do sandbox. A linha das PRs nº 23 a 28 do site soma nove commits além da respectiva main. A falha histórica da nº 63 do sandbox foi corrigida pela nº 64. Preservar essa correção e verificar a revisão acumulada antes de avaliar qualquer integração.

## Verificações do percurso

| Etapa | Evidência observada na primeira execução desta auditoria |
|---|---|
| Edição e envio | O autor salvou o texto em três idiomas, retomou a versão 1 após reinício e submeteu a versão 2. O revisor conferiu o conteúdo em sessão própria. |
| Devolução e correção do evento | A versão 1 conservou o horário de 11h30 e a devolução. O autor corrigiu para 12h, reapresentou e obteve a aprovação da versão 2. |
| Autorização e simulação | A prévia recusou a versão devolvida. A aprovação da versão 2, sozinha, deixou a fila do executor vazia. Depois de uma autorização específica do controlador de testes, a simulação registrou dez etapas e saiu da fila de trabalho. |
| Abrangência | Notícias e Eventos passaram pela simulação editorial. Oito outros catálogos passaram pela revisão. A migração de alunos tem procedimento próprio, com conferência dos dois catálogos. |
| Migrações sucessivas | Duas migrações reconciliadas levaram a projeção de dois alunos e dois pesquisadores a zero alunos e quatro pesquisadores. O segundo vínculo exigiu revalidação após mudança da base. Distribuição final por domínio de 2, 2 e 0. |
| Interrupção e reconciliação | Os ensaios de falha e interrupção exigiram decisão independente. A sequência de migração recusou o avanço antes da reconciliação dos dois resultados. |
| Recuperação e concorrência | Duas gravações concorrentes geraram um único destino. A seleção manteve traduções não escolhidas e excluiu o aluno já migrado. |
| Nova revisão após recuperação | O autor corrigiu a versão 1 devolvida do catálogo de pesquisadores e submeteu a versão 2. Após novo reinício, o histórico conservou os dois motivos, as versões permaneceram consultáveis e a função vigente no catálogo projetado continuou inalterada. |

Os dois novos percursos estão em `tests/browser/integrated-audit-flow.cjs`, chamados pelos roteiros da central e das migrações. O processo de teste `tests/integration/central-pg-worker.cjs` confere a identidade das versões, a evidência da decisão e a recusa de acesso antes da autorização. A conferência é interna ao ensaio e não adiciona operação à interface do navegador.

## Compatibilidade entre as linhas

A comparação usa os cinco módulos de `tools/content-review` alterados pela sequência da PR nº 28 do site, em `f30b763c30b763875b4aec4c3f1144e9efc113e9`, e os homônimos da PR nº 79 do sandbox. Os identificadores abaixo são dos objetos Git de cada arquivo.

| Módulo | Site | Sandbox | Diferença relevante |
|---|---|---|---|
| local-simulation-journal.cjs | [432d5c2f9](https://github.com/guigrigoli-design/lcm-eceme/blob/f30b763c30b763875b4aec4c3f1144e9efc113e9/tools/content-review/local-simulation-journal.cjs) | [c31f5feab](https://github.com/guigrigoli-design/lcm-content-sandbox/blob/30cbba0492be7d142feee732d1d2a9b42b50e890/tools/content-review/local-simulation-journal.cjs) | O diário de ensaio oferece consulta adicional para reconciliação. |
| simulate-approved.cjs | [d7cee8405](https://github.com/guigrigoli-design/lcm-eceme/blob/f30b763c30b763875b4aec4c3f1144e9efc113e9/tools/content-review/simulate-approved.cjs) | [e0d4456ec](https://github.com/guigrigoli-design/lcm-content-sandbox/blob/30cbba0492be7d142feee732d1d2a9b42b50e890/tools/content-review/simulate-approved.cjs) | O ensaio exige evidência de revisão, usa o repositório de testes e exporta apenas o simulador governado. A PR do site admite também dois modos anteriores. |
| simulation-governance.cjs | [c5006f421](https://github.com/guigrigoli-design/lcm-eceme/blob/f30b763c30b763875b4aec4c3f1144e9efc113e9/tools/content-review/simulation-governance.cjs) | [b15d73e13](https://github.com/guigrigoli-design/lcm-content-sandbox/blob/30cbba0492be7d142feee732d1d2a9b42b50e890/tools/content-review/simulation-governance.cjs) | O ensaio inclui a revisão no cálculo da impressão digital. A consulta das designações considera o papel e o catálogo. |
| simulation-reconciliation.cjs | [75adfe56a](https://github.com/guigrigoli-design/lcm-eceme/blob/f30b763c30b763875b4aec4c3f1144e9efc113e9/tools/content-review/simulation-reconciliation.cjs) | [75e30e7e4](https://github.com/guigrigoli-design/lcm-content-sandbox/blob/30cbba0492be7d142feee732d1d2a9b42b50e890/tools/content-review/simulation-reconciliation.cjs) | O ensaio permite consultar etapas e conferir o acesso antes de registrar uma decisão. |
| simulation-retention.cjs | [17ea8ab57](https://github.com/guigrigoli-design/lcm-eceme/blob/f30b763c30b763875b4aec4c3f1144e9efc113e9/tools/content-review/simulation-retention.cjs) | [17ea8ab57](https://github.com/guigrigoli-design/lcm-content-sandbox/blob/30cbba0492be7d142feee732d1d2a9b42b50e890/tools/content-review/simulation-retention.cjs) | Mesmo conteúdo. As dependências e a política de retenção exigem avaliação conjunta. |

A divergência impede presumir que uma confirmação produzida numa linha seja válida na outra. Não sobrepor os arquivos diretamente. O próximo ensaio deve usar entradas sintéticas comuns para conferir o vínculo entre versão, conteúdo, decisão, revisão institucional, repositório e autorização. Deve recusar evidências ausentes ou divergentes, preservar os registros antigos e verificar a compatibilidade dos consumidores dos modos anteriores do simulador. A decisão sobre a retenção e as designações institucionais continua pendente.

## Reprodução, limites e reversão

A cópia de trabalho passou nos 194 casos disponíveis com `node --require ./tests/no-network.cjs --test tests/*.test.cjs`. A [primeira execução integrada](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49217451160) passou nas quatro verificações, incluindo 494 testes do núcleo. As contagens se sobrepõem. O trabalho sandbox-real-driver registra AUDIT_EVENT_OK e AUDIT_RECOVERY_OK. O roteiro final substitui a contagem fixa de reinícios pelo total observado. A execução da revisão final fica associada à PR.

O ensaio usa PostgreSQL descartável, diário SQLite temporário e Chromium. Verificações em seis larguras, de 360 a 1440 px, cobriram os painéis e históricos. Não houve verificação desta revisão em Firefox, WebKit, dispositivos físicos ou serviços hospedados. O sucesso local não substitui a validação do segundo revisor.

Não houve mudança no código de execução do site ou nos esquemas hospedados. Antes de integrar, basta encerrar a PR e voltar à revisão da nº 79. Se já integrada, reverter as mudanças de teste e documentação por PR. Descartar apenas os dados temporários do ensaio. As referências de resguardo preservam código versionado.

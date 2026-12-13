# 03G.5U — Simulação conjunta da migração de alunos

Base da PR nº 74 em `72e0369eca7afaa5e61d934229b0be2819cdb8a0`. Referência de resguardo em `backup/2026-12-13-03g5u-admission-simulation`. Desenvolvimento em `dev/03g5u-admission-simulation`.

## Ensaio na central local

1. O autor envia uma proposta de migração. O revisor designado para iniciação científica e pesquisadores confere os dois cadastros. No teste, ele devolve a primeira versão e aprova a segunda. A aprovação mantém a fila do executor vazia.
2. O controlador do ensaio seleciona a única migração aprovada da base sintética e autoriza a operação para o executor de teste. O navegador não dispõe de comando para conceder essa autorização.
3. Em **Execuções autorizadas**, o executor confere o aluno de origem e o pesquisador proposto. Depois da confirmação, a simulação revalida os vínculos, a versão do rascunho, a decisão, a sessão, o conteúdo, as duas designações e a autorização da operação.
4. O simulador reconstrói os dois documentos com o serviço de transferência. Os demais registros são preservados. O aluno sai da lista de iniciação científica e o pesquisador entra com o domínio aprovado apenas na projeção. Os documentos são materializados em uma tabela temporária em memória, relidos e conferidos com as impressões digitais da proposta. O diário SQLite guarda os dois comprovantes na mesma transação, sem guardar as fichas.
5. O perfil de reconciliação confere o resultado e registra a conclusão. Uma decisão de reconciliação não autoriza nova execução. Os testes reabrem o processo antes e depois dessa conferência.

## Resultado esperado

| Situação | Comprovantes | Tratamento |
|---|---:|---|
| Autorização ausente ou versão divergente | 0 | Recusar antes da reserva |
| Operação em andamento | Indisponíveis para conferência | Aguardar a liberação do bloqueio |
| Conclusão válida | 2 | Conferir os dois arquivos |
| Falha na segunda gravação | 0 | Desfazer a primeira e registrar a falha |
| Encerramento durante a transação | 0 | Preservar a reserva e conferir a interrupção |
| Comprovante incompleto ou divergente | Inconsistentes | Bloquear a certificação |

O controle é conservador. Uma reserva consome a revisão inteira dos dois catálogos no mesmo diário, inclusive após falha ou interrupção. Outra proposta baseada na mesma revisão também fica bloqueada, ainda que trate de outro aluno. Um novo ensaio exige uma base revista ou um ambiente descartável independente. Não há repetição automática. A reconciliação depende de a versão e as designações ainda poderem ser validadas.

## Cobertura, limites e reversão

Os módulos `admission-simulation-local.cjs` e `admission-journal-local.cjs` isolam as verificações e a persistência. O módulo `admission-executor-local.cjs` atende aos perfis da central. A integração com PostgreSQL e Chromium é exclusiva do processo de testes em `tests/integration/central-pg-worker.cjs` e `tests/browser/central-pg-flow.cjs`.

O [primeiro ensaio integrado](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49143219886) registrou ADMISSION_PAIR_OK. A suíte local passou nos 152 casos de `node --require ./tests/no-network.cjs --test tests/*.test.cjs`, incluindo 18 casos de `tests/admission-simulation.test.cjs`. A revisão final inclui o bloqueio de operações ainda ativas e a releitura após a consulta de autorização. A execução de CI do último commit documenta a regressão completa.

A atomicidade vale para o simulador local com diário compartilhado. A consulta de aprovação ao PostgreSQL e a gravação no SQLite são operações separadas. O teste não certifica transação distribuída, concorrência entre instalações distintas, publicação GitHub ou migração hospedada. A designação definitiva, a retenção dos registros e a renovação da autorização após mudança de base exigem definição própria. A interface foi exercitada em Chromium automatizado.

Sem contas reais, merge, alteração hospedada ou implantação. Para descartar o ensaio, encerre os processos temporários, descarte a base sintética e retorne à branch da PR nº 74. Após eventual integração, reverta por PR sem reescrever o histórico.

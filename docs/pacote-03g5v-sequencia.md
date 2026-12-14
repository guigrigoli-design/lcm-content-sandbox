# 03G.5V — Migrações sucessivas na central local

Base da PR nº 75 em `3c711bb90e01519253cdf0278d8af9b2955d8428`. Resguardo em `backup/2026-12-13-03g5v-admission-sequence` e desenvolvimento em `dev/03g5v-admission-sequence`.

## Comportamento

O controlador do ensaio solicita ao simulador a atualização da base após a reconciliação independente dos dois resultados. Cada revisão simulada admite uma única reserva. O diário associa a revisão seguinte à anterior, aos dois comprovantes e à evidência da proposta original. Os identificadores de revisão são sintéticos e não representam commits do GitHub.

Na reinicialização, o serviço reconstrói as migrações em ordem a partir das propostas armazenadas no PostgreSQL descartável. O SQLite guarda as referências e os resumos de integridade. A reconstrução confere a aprovação, a revisão de origem, as duas projeções e a reconciliação de cada etapa. Se faltar uma proposta ou um comprovante, a recuperação é bloqueada. Se outro processo avançar durante a leitura, a projeção parcial é descartada.

O autor encontra **Revalidar** quando outra proposta pendente ou aprovada em revisão anterior ainda corresponde à mesma ficha. A localização usa o conteúdo da ficha, pois a posição do aluno pode mudar. A função, a fotografia e o domínio ficam disponíveis para conferência. Ao salvar, o autor cria um rascunho independente. O envio, a aprovação e a autorização de simulação precisam ser renovados, inclusive quando os campos individuais permanecem iguais, pois os arquivos conjuntos mudaram.

Uma identidade duplicada, uma ficha alterada, uma fotografia inválida ou propostas simultâneas para a mesma ficha impedem o reaproveitamento automático. O histórico do autor assinala as migrações já simuladas e reconciliadas. A resolução de conflitos e a recuperação de reservas que falharam permanecem manuais.

## Ensaio integrado

| Revisão simulada | Alunos | Pesquisadores | Resultado |
|---|---:|---:|---|
| Inicial | 2 | 2 | Os dois pesquisadores originais são a referência |
| Após a primeira migração | 1 | 3 | Beta passa ao domínio 1 |
| Após a segunda migração | 0 | 4 | Álfa passa ao domínio 2 e Beta permanece no domínio 1 |

No ensaio, a proposta anterior de Álfa previa o domínio 3. A nova revisão foi aprovada com o domínio 2. O navegador confirmou a revalidação, o bloqueio da autorização anterior, a nova conferência e a preservação dos pesquisadores após os reinícios. Os dados são fictícios.

## Verificação e limites

O [primeiro ensaio com Chromium e PostgreSQL descartável](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49201168591) registrou SEQUENCE_PENDING_OK, SEQUENCE_REVIEW_OK e SEQUENCE_OK. A cópia local passou em 167 casos com `node --require ./tests/no-network.cjs --test tests/*.test.cjs`, incluindo os 15 de `tests/admission-sequence.test.cjs`. A revisão final reforça a comparação dos dois arquivos antes da nova reserva, a detecção de propostas ambíguas e o descarte de uma leitura concorrente. Os resultados completos ficam vinculados ao commit da PR.

Os módulos de sequência, diário e simulação ficam em `tools/content-review`. A central usa `central-admission-local.cjs` e `central-local.js`. A integração está em `tests/integration/central-pg-worker.cjs`, `tests/browser/central-pg-flow.cjs` e `tests/browser/admission-sequence-flow.cjs`.

O avanço é solicitado pelo controlador do ensaio e a revisão fica disponível após o reinício. A projeção se limita ao fluxo de migrações. O editor geral continua na base original. A recuperação depende da disponibilidade das submissões históricas na fila de revisão, que tem limite de 100 registros. Não há garantia de sincronização entre instalações com diários independentes nem de transação distribuída entre os bancos. Nenhuma alteração hospedada ou publicação integra este pacote.

Para reverter antes de integrar, encerre o ensaio e descarte apenas os bancos temporários. Retorne à base da PR nº 75. Uma reversão posterior deve ser feita por PR, preservando o histórico.

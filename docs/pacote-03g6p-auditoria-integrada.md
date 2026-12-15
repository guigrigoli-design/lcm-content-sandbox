# 03G.6P — Auditoria integrada e referência candidata do ciclo 03G.6

## Parecer

Aprovar a referência de desenvolvimento para revisão independente, não para implantação. A PR 94 passou pelos quatro grupos de CI (557 testes de núcleo, 102 de integração, ensaio Chromium UNIFIED_CENTRAL_OK). O código permanece em rascunho. Não há validação ao vivo de DEV nesta auditoria.

## Referências verificadas pelo GitHub

- Site main: 1d04d278528f770bf098d28b4e778600e14f3c6b. PR 29: 0b674180eadf2b8ccabd66192029bda567bc136a, 11 commits à frente de main, 27 arquivos na comparação.
- Sandbox main: fe1188dea41866db08af7be0b0d0e63a57c7a0de. PR 94: 7d7effeae4b3eaf918d979e185c4f095cc4b8257. Desde 45b9a6deedf916db0d73c4a8b68d98cba7753b83, 60 commits e 87 arquivos. A comparação de main até o candidato retornou 200 commits e 300 arquivos; não tratar a listagem de 300 como inventário exaustivo.
- Cinco fixtures de acesso conferidas por Git blob, idênticas às cinco migrações do candidato do site. Isso não comprova o estado remoto de DEV. A divergência histórica de timestamps DEV/Git registrada em 03G.6B exige nova conferência antes de qualquer intervenção.
- O manifesto 03g6p-audit-baseline.json congela os blobs comparados. Os testes locais conferem a referência do sandbox, não consultam o site em rede nem homologam um destino.

## Mapa de dependências

| Camada | Componentes | Contrato |
|---|---|---|
| Base institucional | cinco migrações de acesso, perfis e sessões | administrador único, corte de sessão, convites preservados |
| 03G.6D | preview-increment, approved_preview | destino descartável, sessão AAL2, versão e permissão |
| 03G.6E | review-mandate | emissor, revisor, decisão única, vinculação de evidência |
| 03G.6F | review-recovery | recibo e decisão na mesma transação; recuperação sem reenvio |
| 03G.6G–I | desk, center, checkpoint-store, app | referência privada, recuperação e revogação concorrente |
| 03G.6J–K | shared-queue.mjs, shared-queue/install.sql, server.cjs | fila por ator/sessão, leitura exclusiva |
| 03G.6L | mandate-continuity | sucessão atômica sem reabrir decisão |
| 03G.6M | mandate-supervision | inventário administrativo paginado |
| 03G.6N–O | supervision/console.cjs, history.cjs, central.cjs, central-local.js | navegação local segregada, operações sensíveis bloqueadas |
| 03G.6A / executor | approval-contract, simulator, journal, governance, reconciliation | vínculo da aprovação e execução simulada; escopo separado por repo |

## Compatibilidade entre repositórios

Cinco módulos têm blobs idênticos: approval-contract, editorial-simulation-local, local-simulation-journal, simulation-governance, simulation-reconciliation. Três diferem: simulation-scope (repositório e seletor de catálogo), gate (literal do repositório), simulate-approved (site ainda oferece createSimulator e createPersistentSimulator além de createGovernedSimulator, com caminho de compatibilidade legado; sandbox apenas governed). Não substituir arquivos por cópia indiscriminada. Preservar os caminhos legados do site enquanto houver consumidores; confirmar em testes cruzados. As interfaces locais e os drivers de leitura do sandbox não integram a distribuição pública.

## Redundâncias e lacunas

Supervision/index.html e central-local.js têm apresentações semelhantes; preservar a primeira como ensaio de isolamento até a integração, e planejar extração de componentes sem remover cobertura. Reviewer demo e central demo também são caminhos de ensaio distintos. Os seis perfis da central usam credenciais sintéticas, não uma identidade institucional unificada. Os testes PostgreSQL e Chromium ainda não equivalem a uma cadeia navegador–identidade institucional–PostgreSQL–site hospedado. Não ampliar a RLS com base na demonstração.

A instalação incremental segue D, E, F, K, L, M. Os testes atuais suspendem K, L e M em seus respectivos módulos, e D/E/F conjuntamente no encerramento. Falta um ensaio de suspensão de todos os módulos ativos na mesma transação, após drenagem das conexões, em ordem inversa M, L, K, F, E, D. Não considerar a suspensão parcial como prova da reversão integrada. Suspensão preserva registros; não é remoção nem restauração de dados.

## Portões para transição a DEV (todos pendentes salvo referência de código e CI do sandbox)

1. Revisão independente e aprovação expressa de escopo; preservar PRs e cópias de segurança.
2. Definir autoridade humana do emissor, elegibilidade de revisores, separação de competências, trilha de responsabilidade, mapeamento a perfis reais sem violar administrador único. Manter convites bloqueados.
3. Auditoria somente leitura da linha de base DEV, por responsável autorizado: histórico de migrações, esquema, RLS, grants, funções, identidade, sessões, bindings, versão implantada e backup verificável. Não reaplicar as cinco migrações.
4. Propor transporte real unificado, com autenticação de servidor, segredos e pools segregados, sem publicar as rotas de ensaio. Verificar expiração, revogação e reconciliação de tentativas locais.
5. Elaborar candidatos de migração e suspensão específicos de DEV, separados dos scripts de ensaio; homologar instalação, interrupção, concorrência e suspensão conjunta em base descartável.
6. Revisar compatibilidade e distribuição do site em branch própria a partir da PR 29, com testes cruzados nas revisões fixadas. Nenhum código local ou segredo distribuído.
7. Somente após autorização específica, ensaio DEV com usuários sintéticos autorizados, conferência antes/depois e suspensão verificável. Sem produção, sem convites, sem alterações de usuários existentes.

A auditoria não cria uma migração DEV, não executa a suspensão, não altera o site, não aprova merge e não afirma que o protocolo do segundo revisor foi concluído. Próximo incremento sugerido: ensaio único de suspensão integrada com todos os módulos ativos, teste de rollback e conferência dos privilégios residuais, ainda no sandbox.

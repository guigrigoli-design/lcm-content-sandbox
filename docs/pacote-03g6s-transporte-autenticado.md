# 03G.6S — Roteador autenticado de competências

Base: PR 97, b317dd7e42ffc5054b64018e86beb83ab73e865c, quatro grupos de CI aprovados. Modo local-test exclusivamente. Não abre servidor HTTP, não valida JWT criptograficamente por si, não implanta endpoint e não cria privilégios.

## Contrato

O roteador recebe somente bearer e command. A identidade é resolvida pelo contrato 03G.6R e o papel funcional decorre do perfil cadastral, nunca de parâmetro do navegador. O provedor confiável authorize deve devolver uma autorização ativa com id, usuário, sessão, papel, HEAD, vigência, proposta, mandato, ação e página correspondentes exatamente à solicitação; não pode simplesmente ecoar a solicitação em uma integração real. O provedor deve verificar as competências e o escopo efetivos no armazenamento autoritativo. A autorização local de sessão tem identificador e vigência estáveis; escopos por comando são conferidos novamente. O HEAD e a identidade são reavaliados antes e depois do serviço e durante consultas internas do revisor. A decisão continua condicionada ao mandato e à validação transacional do serviço existente.

Autor: apenas leitura da própria fila. Revisor: listagem, abertura, reserva do checkpoint, gravação explícita e consulta de recibo conforme página. Não há criação ou submissão de propostas neste transporte. Gestor, emissor, executor e reconciliador não são roteados. Não há alteração de cadastro, designação institucional ou convites.

## Continuidade e proteção

Uma instância de manipulador por par usuário/sessão, uma operação concorrente por sessão, máximo configurável de sessões e tombstones no processo, máximo de 100 tentativas de gravação por sessão no roteador. A atualização do token com mesma identidade não recria o manipulador. Se houver resposta ambígua após encaminhamento de uma gravação, retornar TRANSPORT_WRITE_UNCONFIRMED, bloquear save/write nessa sessão e permitir somente consultas novamente autorizadas. A tentativa não é reenviada automaticamente. A defesa persistente continua no checkpoint e nas restrições do PostgreSQL; o conjunto em memória não substitui persistência entre processos. Logout invalida a sessão local do roteador, não a sessão Auth hospedada. Uma falha de identidade antes da resolução do par usuário/sessão não cria tombstone; cada nova solicitação exige identidade válida.

O roteador não promete atomicidade da revalidação final com o commit. Uma resposta perdida ou uma mudança de autorização após commit não implica inexistência da decisão. Não repetir. Uma falha no provedor ou no serviço não deve expor detalhes privados ao cliente. O encerramento local pode descartar estado volátil; o recibo deve ser recuperado por checkpoint persistente e pela sessão autorizada conforme contratos anteriores.

## Testes

Sete testes unitários cobrem autor somente leitura, parâmetros indevidos, autorização ausente ou alterada, renovação do token, logout, tentativa repetida, resposta ambígua e concorrência. O ensaio adicional em shared-queue-pg.cjs liga o roteador ao contrato de identidade, à fila, ao centro de revisão, ao serviço de decisão com comprovante e à recuperação no PostgreSQL descartável. A identidade de teste usa token sintético e consulta privilegiada exclusivamente na fixture; o provedor de autorização usa concessão sintética e a fila real para conferir o mandato. Após registrar a decisão, simula perda da resposta, verifica que há um único comprovante, consulta o histórico e bloqueia a recuperação após revogação.

A nova CI deve ser conferida antes de considerar o candidato homologado.

## Pendências

Provedores institucionais de JWT, leitura restrita de identidade e autorização específica, autoridade humana dos quatro papéis indefinidos, persistência de sessões do roteador, transporte HTTP real e segurança de borda, integração da central visual com esse transporte, auditoria de DEV em leitura, revisão independente, migrações específicas e autorização de implantação. Não usar o provedor sintético, o acesso privilegiado da fixture ou a concessão em memória em DEV/PROD. Nenhuma alteração em site, banco hospedado, usuários, convites ou branches principais.

Próximo incremento: definir e ensaiar o adaptador de fronteira HTTP exclusivamente local, com autenticação e resposta limitada, sem conectar provedores hospedados.

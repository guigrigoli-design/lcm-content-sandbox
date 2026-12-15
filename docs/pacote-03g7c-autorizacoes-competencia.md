# 03G.7C — Autorizações por competência

Base PR 107, 49ad6efa9059d1403b6d490e9a3d8845f37edbf8. CI 49573377634: quatro grupos aprovados, inclusive JWT_CRYPTO_WORKERD. A auditoria 03G.7A permanece histórica; nenhum de seus 40 artefatos críticos/SQL fixados foi alterado.

## Contrato

institutional-identity/authority.cjs valida registros explícitos obtidos de um provedor confiável readAuthorization(scope). Somente local-test, repositório sandbox, autoridade sintética de ID previamente fixado e revisão de política SHA-40 fixada na configuração. O provedor deve consultar registros existentes, nunca gerar autorização a partir da solicitação; o contrato não implementa emissão, renovação, armazenamento persistente ou atribuição de autoridade humana. Snapshot deve conter uma autoridade e exatamente um grant correspondente. Ausência, duplicidade ou falha do provedor bloqueiam a operação.

O grant vincula identificador, autoridade/revisão de política, usuário, sessão, papel operacional, perfil institucional, domínio, criação e cutoff da sessão, HEAD, ação, página, proposta e mandato. Verifica vigência da autoridade e grant, ausência de revogação, grant concedido após início da sessão e dentro da vigência da autoridade, limite experimental de cinco minutos. Não admite autoridade com ID igual ao do beneficiário. Essa comparação de identificadores é uma proteção de fixture, não prova de segregação humana em produção. A autoridade de ensaio tem kind rehearsal-only e não é um perfil do site.

### Matriz de competências

| Perfil institucional | Competência elegível | Escopo deste incremento |
|---|---|---|
| Administrador | Autor | list/mine, sessão própria |
| Pesquisador | Revisor | list/received, open/status/save/write/read com escopo exato |
| Coordenador | Revisor | mesmas ações, domínio vigente obrigatório |
| Não definida | Emissor, gestor, executor, reconciliador | bloqueados |

A autorização de listagem não concede automaticamente acesso a uma proposta ou a outra ação. Para ações individuais, proposta e mandato são obrigatórios; a fila e as funções SQL existentes verificam participação, versão, evidência, sessão e exclusividade. Não se presume equivalência entre uma competência humana e o login técnico PostgreSQL. O domínio é vinculado ao perfil vigente, sem inventar uma regra adicional de distribuição de propostas por domínio.

## Integração

createAuthorizedReviewService compõe o serviço 03G.6W sem alterar seu código fixado. Reconstitui o contexto por comando, resolve a identidade antes e depois da consulta da autoridade e revalida HEAD. A evidência interna de autoridade, grant, escopo e perfil deve permanecer estável durante a invocação; alteração ou revogação provoca recusa conservadora. O grant projetado para o serviço tem exatamente o formato previamente homologado. O usuário não recebe registros internos, metadados de autoridade ou evidência. Erros de mutação potencialmente encaminhada preservam STATELESS_MUTATION_UNCONFIRMED. Nenhum reenvio automático.

A integração não garante atomicidade da revogação externa com o commit PostgreSQL. A autorização institucional real deverá ser validada em fronteira transacional apropriada, e a fonte de registros deverá assegurar unicidade e imutabilidade dos identificadores, histórico, rastreabilidade e revogação durável. Um grant não vincula o motivo/decisão ou UUID da tentativa em si; essas verificações permanecem no contrato de comando, mandato e checkpoint. Não é assinatura digital de decisão nem autorização de publicação.

## Ensaios

Seis testes offline cobrem ausência/duplicidade, escopo exato, perfil/sessão/domínio, competências indefinidas, vigência/revogação e falha do provedor. Dois subtestes integrados usam JWT ES256 assinado por chave sintética, contrato de identidade com leitura real das tabelas Auth/perfil do PostgreSQL descartável, registros explícitos de grant em memória da fixture (não criados pelo callback de consulta), fila/checkpoint/decisão/recibo reais. Demonstram falta de grant por ação, revogação antes da decisão, substituição explícita do registro, recuperação autorizada, revogação da autoridade e mudanças de evidência durante consulta. A leitura privilegiada de identidade é somente de fixture, não candidata de produção. O leitor de fila é restaurado apenas sob gate descartável após a suspensão anterior e suspenso novamente antes do ensaio integrado. Nenhum SQL novo ou alteração institucional. CI pendente.

## Decisões pendentes e próximos portões

A autoridade humana habilitada a emitir/revogar grants, regras de acumulação e revisão, vigência institucional e armazenamento autoritativo exigem decisão formal. Não elevar o administrador atual automaticamente a emissor/gestor/executor/reconciliador. A matriz atual limita-se à elegibilidade já documentada em 03G.6R, e a autoridade de teste não deve ser provisionada em DEV. O limite de cinco minutos é candidato. O portão G02 continua pendente institucionalmente, assim como o provedor real de JWKS e fotografia de Auth do G01.

Próximo 03G.7D: preparar gerenciamento de sessão e revogação distribuída, com ensaio de corte e término de sessão e sem criar/alterar usuários ou sessões institucionais. Nenhuma mudança DEV/PROD, main, merge, publicação ou desbloqueio de convites.

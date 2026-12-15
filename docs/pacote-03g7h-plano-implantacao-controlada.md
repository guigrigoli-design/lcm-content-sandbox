# 03G.7H — Plano condicionado de implantação institucional controlada

Data: 15/12/2026. Decisão atual: **NO-GO para qualquer alteração hospedada**. Preparação documental exclusivamente em sandbox. A autorização anterior cobre leitura DEV, não deploy, merge, migração ou alteração de Auth/Access. PROD excluído em todas as fases deste plano.

## 1. Evidências e escopo

PR 119, commit 9179bf9801f49cbabe4262988ce4190e73260bf0, CI 49611856995 (4/4 jobs) e 49611857039 (1/1 job) aprovadas. Três testes de integridade da revisão aprovados; 635/635 núcleo. CI integrada 123/123 com os dois marcadores PRIVATE_BROWSER_WORKER_PG_OK e EIGHT_COMPONENT_SUSPENSION_OK. Não somar as suítes sobrepostas. O candidato experimental continua sendo b9dbcbe10d38f9f93cae9580f27a8c4ae8094d5e, PR 118; a PR 119 é pacote documental, não parecer do revisor. Site PR 29 permanece em 0b674180eadf2b8ccabd66192029bda567bc136a, main 1d04d278528f770bf098d28b4e778600e14f3c6b, 11 commits à frente, 27 arquivos, sem merge, verificados novamente. Ainda não existe candidato integrado de distribuição institucional. Não substituir os gates local-test por strings de produção.

Manifesto docs/03g7h-deployment-readiness.json: candidato, 12 pré-requisitos P01–P12, fases H0–H5, dez condições de parada, 12 verificações T01–T12. É inventário documental, não motor de autorização nem workflow de deploy. Estados pendentes não são preenchidos automaticamente. Nenhum novo acesso remoto realizado.

## 2. Responsabilidades propostas (designações pendentes)

| Função | Responsabilidade | Restrição |
|---|---|---|
| Autoridade institucional competente | Aprovar política, escopo, janela, mudança e contingência | Não inferir competência de perfil técnico ou de administrador LCM |
| Segundo revisor independente | Parecer R01–R12, revisão do candidato integrado e aceite das evidências hospedadas | Não substituir decisão da autoridade; não aprovar em nome dele |
| Responsável técnico pelo site | Preparar diff, bundle, configuração segregada, testes e plano de reversão | Sem autorização autônoma de implantação |
| Responsável por Supabase DEV | Validar catálogo, migração, ACL, backup, restauração e drenagem | Sem consulta a PROD, sem alteração de usuários existentes |
| Responsável por Cloudflare DEV | Validar Worker, rotas, Access, Hyperdrive, TLS e cache | Sem alterar DNS/rotas PROD, sem ampliar acesso por conveniência |
| Autoridade de vínculos/grants | Constituir e revogar registros segundo política aprovada | Segregação do beneficiário; trilha auditável; sem emissão automática |
| Responsável pelo incidente | Coordenar contenção, registrar efeitos, recomendar suspensão ou reversão | Ações emergenciais previamente delimitadas e expressamente autorizadas |

Os nomes e competências reais devem ser formalmente registrados antes de qualquer fase com escrita. Estas funções não são novas permissões de banco ou novos perfis humanos.

## 3. Sequência e autorização

H0: planejamento documental atual. H1: auditoria somente leitura e governança. P01–P03 são condições de conclusão de H1, não impedimento à coleta de evidências. H2: elaboração offline do candidato integrado e recuperação, com P01–P08 como condições de conclusão. A preparação técnica pode avançar em paralelo, sem acesso de escrita hospedado. H3: primeira validação hospedada isolada, somente após P01–P09. H4: disponibilização DEV restrita, somente após P01–P12. H5 (escrita editorial e qualquer PROD) excluído; exige outro escopo.

H3 não exige evidências que somente podem ser produzidas durante H3. Exige, antes de começar, desenho e ensaio descartável aprovados, configuração DEV verificada em leitura, candidato integrado fixado, revisão independente do candidato, backup/recuperação comprováveis e autorização específica P09. P10 é resultado de H3, P11 aceite independente posterior, P12 autorização específica de H4. Não utilizar autorização de H3 para ampliar audiência ou disponibilizar a aplicação. G01–G10 não são declarados integralmente satisfeitos antes dos testes hospedados. Nenhum recurso experimental deve ser exposto a público aberto.

Cada autorização deverá identificar: autoridade competente, decisão expressa, SHA do candidato e hash do bundle/migrações, projeto DEV myfgimscxvczmkhxunij e Worker lcm-eceme-dev, recursos/rotas/bindings efetivamente envolvidos, lista precisa de mudanças permitidas, janela de validade, audiência de teste e operações de contingência autorizadas. Revalidar identidade do destino e conteúdo no início e antes de cada ação. Alteração de qualquer artefato ou término da janela invalida a autorização para prosseguimento. Sem merge implícito. O modelo é para futuro preenchimento; não é autorização concedida.

## 4. Preparação técnica anterior a H3

- Completar E03/E07–E12: ACL/memberships/owner e exposição Data API; Auth (emissor, JWT, MFA, sessão, revogação); Worker/versões/tráfego/rotas; Access/política; Hyperdrive/TLS/cache; backup/recuperação; relatório. Registrar avaliação do alerta de senhas comprometidas e comprovar bloqueio de convites sem invocá-los.
- Definir autoridade humana e processo auditável de vinculação/retirada e grant, com separação de funções e proteção da janela transacional. Não usar emails como prova de correspondência.
- Preparar candidato integrado em branch isolada, reconciliando validador compartilhado, preservando assets públicos e mantendo arquivos privados exclusivamente atrás da fronteira; verificar bundle inteiro e dependências transitivas. Nenhum script do sandbox constitui migração hospedada. Criar migrações DEV específicas, revisadas, com nomes/versões/ordem e hashes fixados, sem reaplicar as cinco migrações existentes.
- Não usar pipeline institucional autenticado que consulta PROD. Construir procedimento independente DEV; não provisionar bindings, credenciais ou segredos até autorização específica. Validar projeto, banco, papel e conexão efetivos em modo fechado. Identidade privilegiada de fixture não é provedor real.
- Documentar versão Worker anterior, distribuição/rotas/Access, inventário de schema/ACL, migrações, estado agregado de administrador, controles de convites, referência do backup, janela de retenção, procedimento e resultado de restauração em cópia isolada. Não capturar credenciais ou dados pessoais. RPO/RTO e limites operacionais devem ser aprovados, não presumidos. Se não houver backup verificável e recuperação exercitada, NO-GO.

## 5. Execução futura de H3 (não executar agora)

Abrir registro de mudança com P01–P09 satisfeitos, autorização vigente, responsáveis e canal de incidente. Registrar baseline de leitura e confirmar ausência de drift. Conter novas entradas para o componente privado antes de alterar estruturas; manter portal público funcional. Preparar backup/recuperação conforme autorização. Aplicar somente migrações institucionais revisadas e especificamente autorizadas, com controle transacional quando suportado, conferir efeitos antes de prosseguir. Não executar o install.sql descartável. Provisionar apenas as conexões e privilégios mínimos aprovados, verificar isolamento e origem DEV. Disponibilizar o candidato em rota privada isolada, protegida antes da exposição dos ativos, com gravações/convites bloqueados e sem promover tráfego público ou alterar DNS PROD. Executar T01–T11 em audiência autorizada; T12 é condição de H4. Não criar ou modificar contas existentes; eventual conta sintética ou sessão de teste exige autorização expressa separada no escopo H3. Não degradar AAL, revogar sessão ou emitir grant de usuário real para simular falhas; usar fixture/ator de teste aprovado. Não enviar convite como teste de bloqueio. Não registrar tokens nos logs. Aumento de tráfego/audiência exige aprovação H4.

## 6. Verificações pós-mudança

| ID | Evidência e critério | Ação diante de falha |
|---|---|---|
| T01 | SHA/bundle/migrações, projeto e Worker exatos; configuração aprovada | Parar |
| T02 | Portal público DEV preservado; nenhum ativo privado/fixture/SQL/relatório em dist ou rota pública | Conter |
| T03 | Access aplicado a todas as rotas privadas; anônimo e token indevido negados | Conter |
| T04 | JWT Auth e identidade viva, AAL2 e política de sessão comprovados | Conter |
| T05 | Titulares cruzados, link ausente e grant ausente/revogado recusados com atores autorizados | Conter |
| T06 | Logins segregados, ausência de acesso direto/elevação, ACL/RLS/owner e Data API conferidos | Suspender novas entradas |
| T07 | Comandos editoriais de escrita recusados; bloqueio de convites comprovado por configuração e teste não emissor | Conter |
| T08 | Catálogo e histórico reconciliados; administrador único ativo preservado; nenhum efeito inesperado | Parar e reconciliar |
| T09 | TLS, cache, pool, encerramento de conexão, erros genéricos; sem vazamento de dados | Suspender |
| T10 | Revogação de ator de teste; resultado incerto não tratado como inexistente nem repetido | Parar e reconciliar |
| T11 | Contenção/drenagem e recuperação ensaiadas conforme escopo; preservar registros | NO-GO |
| T12 | P10/P11/P12 documentados, aceite independente e autorização de H4 | Permanecer isolado |

T01–T12 atualmente NÃO EXECUTADOS no contexto de uma implantação. Aprovações históricas de sandbox e auditoria de leitura são evidências de entrada, não resultados pós-mudança. Registrar horário, alvo, SHA, estado, evidência minimizada, responsável e divergência por teste. Não inventar limiares de latência, tempo de rollback ou SLA; estabelecer antes da janela.

## 7. Contingência e rollback

Gatilhos de parada: destino incorreto, drift ou artefato não revisado, autorização ausente/expirada, rota pública indevida ou exposição de ativo privado, falha de autenticação/ACL, convite/escrita habilitada, mudança inesperada de usuário/dados, transação sem resultado confirmado, backup/recuperação indisponíveis ou ausência de evidência/telemetria obrigatória.

Procedimento condicionado:
1. Interromper sequência e novas requisições privadas pelo mecanismo previamente autorizado; não alterar PROD nem desativar o portal público inteiro por padrão.
2. Preservar logs minimizados, hashes, estado transacional e registro de incidente; drenar conexões e identificar transações em voo. Em resultado incerto, não repetir mutação, não presumir rollback; reconciliar estado e recibos por consulta autorizada.
3. Avaliar suspensão institucional específica previamente revisada e autorizada. O ensaio de oito componentes orienta a ordem (registro de autoridade, checkpoints, supervisão, continuidade, fila, recuperação, mandatos, preview), mas não autoriza rodar SQL descartável no DEV. Revogação de privilégios não cancela consultas em voo; exigir drenagem.
4. Reverter o Worker DEV para versão conhecida somente se compatível com o catálogo resultante e autorizado; não presumir que revertendo código se revertem migrações. Se não for compatível, manter componente privado contido até decisão técnica. Preservar registros, não fazer DROP/TRUNCATE ou reparo de histórico. Restauração de backup em infraestrutura institucional exige avaliação de perda de dados, autorização e plano específico; preferir validação em cópia isolada.
5. Verificar por leitura baseline e efeitos, identidade do projeto, integridade de registros, ACL/RLS, administrador único, convites bloqueados e portal público. Documentar diferenças esperadas e não esperadas. Nenhuma retomada automática. Novo parecer e autorização para retomada se houver mudança de SHA/estado ou incidente material.

## 8. Próxima decisão

Estado atual: H0 em preparação; H1/H2 ainda não concluídos, H3/H4 bloqueados, H5 excluído. P01–P12 pendentes. Os próximos insumos externos concretos são: parecer independente sobre PR 118/29 conforme protocolo 119; evidências de painel DEV Cloudflare e Supabase para fechar E07–E11 e E03/E12; definição formal das autoridades. A preparação de um candidato integrado offline pode continuar em paralelo, mas não haverá avanço hospedado sem essas condições. Não foram realizados merges, deploy, migrações, alteração de configuração, usuários, convites ou acesso PROD.
# 03G.7E — Protocolo de auditoria DEV exclusivamente em leitura

Estado: PREPARADO, NÃO EXECUTADO EM DEV. Data: 2026-12-15. Base: PR 109, 9263dc10138c65bba9196b23ac59c998d2478c9f, CI 49586083134, quatro grupos aprovados (609 núcleo, 135 integração PostgreSQL, 5 HTTP). A preparação não altera o manifesto histórico 03G.7A.

## 1. Identidade e autorização

Referências recuperadas dos registros anteriores do projeto; confirmar no painel/connector autorizado antes de qualquer consulta ao banco.
- DEV: LCM-ECEME-DEV; Supabase project ref myfgimscxvczmkhxunij; Worker lcm-eceme-dev.
- PROD (excluído de qualquer acesso): Supabase project ref fskzxgkvblyltxkkjmqs; Worker lcm-eceme-prod.
- Repositório institucional: guigrigoli-design/lcm-eceme, PR 29, candidato 0b674180eadf2b8ccabd66192029bda567bc136a, não mesclado. Configuração Wrangler em main, blob 01d51acdded8aa8002c036720bc8e7da1683fc50, estática, nome lcm-eceme-prod. Não confundir código versionado com estado remoto DEV.
- Autorizar especificamente a auditoria 03G.7E em leitura de Supabase DEV e Cloudflare DEV antes de executar. A autorização de etapas anteriores não é renovada por este documento. Não solicitar senhas, tokens, chaves privadas ou credenciais de serviço no chat.

## 2. Inventário de evidências

| ID | Fonte | Evidência mínima | Situação inicial |
|---|---|---|---|
| E01 | Supabase projeto | ref, nome, região, estado e versão PG | não verificado |
| E02 | Histórico de migrações | cinco versões/nome, equivalência do conteúdo com hash normalizado se disponível | não verificado |
| E03 | Catálogo PG | tabelas/rls/ACL efetivas, funções, triggers, políticas e índice único | não verificado |
| E04 | Catálogo Auth | dez colunas exigidas de users/sessions, tipos; nenhum registro individual | não verificado |
| E05 | Perfis agregados | restrição de administrador único e existência de um ativo | não verificado |
| E06 | Papéis técnicos | existência, atributos, memberships e privilégios mínimos | não verificado |
| E07 | Configuração Auth | algoritmo de assinatura, issuer, audiência, TTL JWT, MFA, duração/ociosidade/sessão única, logout | não verificado |
| E08 | Cloudflare DEV | Worker, versão, distribuição de tráfego, rotas/domínios e nomes/tipos de bindings, sem valores | não verificado |
| E09 | Cloudflare Access | aplicação protegida, regras/políticas, MFA, alcance e comportamento de bloqueio | não verificado |
| E10 | Hyperdrive | existência, isolamento de identidades, cache e TLS; não criar bindings | não verificado |
| E11 | Recuperação | evidência documental de backup e reversão, sem criar/restaurar backup | não verificado |
| E12 | Comparação | discrepâncias, impacto, classificação e portões G01–G10 | não verificado |

## 3. Procedimento

1. Conferir a identidade do projeto com a fonte autorizada, registrar data UTC, responsável, identificação DEV e escopo. Se não houver concordância inequívoca, interromper. Não confiar no nome do banco postgres para distinguir DEV e PROD.
2. Consultar apenas metadados de projeto e migrações do ref DEV fixado. A lista de versões não prova igualdade semântica. Comparar a correspondência histórica abaixo e, quando autorizado e disponível, gerar hashes SHA-256 normalizados das fontes de migração (CR removido, trim, mesma representação de arquivo). Se a API devolver statements fragmentados, não alegar igualdade de bytes: documentar método e comparar definições reconstruídas sobre banco descartável. Não extrair ou armazenar SQL remoto bruto se contiver valores sensíveis.
3. Revisar e executar, por conexão explicitamente aprovada em leitura, tools/content-review/dev-audit/metadata-readonly.sql. É um inventário estático, sem runner remoto, em transação REPEATABLE READ READ ONLY com timeout e ROLLBACK. Retorna metadados/fingerprints e dois booleanos agregados; nenhum perfil individual, sessão, convite, token, conteúdo editorial ou corpo de função. Funções hash e inventário não executam funções LCM. Executar o arquivo inteiro na mesma conexão; se a interface não preservar a transação, não adaptar para execução fora dela. O script não verifica ref remoto por si só. Não usar como migração. O teste CI é apenas ensaio descartável, não evidência DEV.
4. Examinar ACL por coluna e schema, memberships herdadas, owner, PUBLIC, grants de função, exposição Data API, RLS e conteúdo semântico das funções e políticas em ambiente controlado. O inventário inicial não é análise exaustiva: fingerprints precisam de comparação equivalente (versão PG, configuração, DDL) e a ausência de metadado visível pode significar falta de privilégio. Não promover um check incompleto a confirmado. Não consultar pg_authid, senhas, chaves ou configurações com segredos.
5. Verificar a configuração Auth pela interface autorizada: algoritmo, issuer, audiência, validade de JWT, MFA, duração e ociosidade, sessões simultâneas, anon e revogação. Não alterar chaves, usuários, sessões, convites ou políticas. Não exportar configurações completas que possam conter segredos.
6. Cloudflare: utilizar inspeção autenticada em leitura; listar somente a configuração do Worker DEV e proteção Access correspondente, nomes de bindings, distribuição e condições de acesso em forma resumida. Não exportar e-mails ou listas nominais de políticas. Não ler valores de secrets, não criar API token, não modificar DNS, Cache, Access, Worker, bindings, rotas, Hyperdrive ou tráfego. Se não houver integração disponível, utilizar evidências redigidas do painel, classificando a verificação como documental e não como consulta direta.
7. Relacionar cada item a G01–G10. Resultado confirmado somente com evidência atual e comparação válida; divergente exige bloqueio e proposta separada; não verificado também bloqueia. A auditoria não autoriza correção, migração, merge, ativação de convites ou implantação.

## 4. Histórico esperado (não reexecutar)

| Migração | Git | DEV histórico |
|---|---|---|
| access_foundation | 20261206000100 | 20261207033352 |
| single_admin_invite_audit | 20261207041000 | 20261207040903 |
| admin_profile_management | 20261207042000 | 20261207041608 |
| session_cutoff | 20261207043000 | 20261207042031 |
| invite_session_binding | 20261208024413 | 20261208032138 |

Hashes canônicos de origem: tools/content-review/access-history-03g6b.json. Os cinco blobs em main foram novamente conferidos com docs/03g7a-release-audit.json e coincidiram. Isso não constitui nova inspeção de DEV.

## 5. Evidências e saída

Relatório final deve registrar fonte, horário UTC, ref, revisão, método, evidência sanitizada, situação (confirmado/divergente/não verificado), impacto e ação proposta. Não registrar credenciais nem dados individuais no Git. Preservar auditorias anteriores. A PR 03G.7E é somente preparação; G04 não verificado até auditoria efetiva, mesmo com CI verde. Nenhum dos demais portões institucionais é automaticamente satisfeito por essa CI.

Próximo passo: autorização específica do usuário para auditoria em leitura do ref e Worker DEV identificados, excluindo PROD e qualquer escrita; depois execução das verificações disponíveis e preparação do relatório. A integração controlada 03G.7F depende da avaliação dos resultados e de autorização própria.

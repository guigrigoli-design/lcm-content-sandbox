# 03G.7E — Relatório parcial da auditoria DEV executada

Data: 2026-12-15. Autorização expressa do usuário: auditoria Supabase DEV e Cloudflare DEV exclusivamente em leitura, preservando usuários, configuração, bloqueio de convites e PROD. Base de procedimento: PR 110, c793b20d257cca4e1bfdff8ea12dc694628f513c, CI 49586921979 (4/4 grupos aprovados). Nenhum acesso a PROD. Nenhum comando de escrita, migração, execução de RPC operacional, mudança de configuração, logout, convite, deploy ou merge realizado.

## Evidência direta Supabase

Projeto consultado pelo ref autorizado: myfgimscxvczmkhxunij, nome LCM-ECEME-DEV, ACTIVE_HEALTHY, região sa-east-1, versão PostgreSQL 17.12.0.002 (server_version_num 170012), canal GA, criado 2026-12-07. As consultas SQL foram feitas em transação REPEATABLE READ READ ONLY, com timeouts e ROLLBACK. A interface retorna o último SELECT; por isso, o inventário foi repetido em uma única projeção JSON de nove consultas de metadados, preservando a transação e confirmando read_only=true. Não foram consultadas linhas individuais de Auth, perfis, convites ou conteúdo.

### Histórico

A listagem devolveu exatamente os cinco registros históricos esperados. Cada registro possui um elemento no array statements. A primeira comparação usando btrim (remove espaços, não todas as quebras de linha) produziu hashes diferentes. A nova consulta removeu CR e espaços em branco nas extremidades com regexp_replace(...,'^[[:space:]]+|[[:space:]]+$','','g'), reproduzindo a normalização do comparador 03G.6B para estes arquivos. Resultado: cinco hashes coincidentes com a referência Git.

| Nome | Versão DEV | SHA-256 normalizado |
|---|---|---|
| access_foundation | 20261207033352 | 4748e765eb587dbb97ee212de8c6f3b174557f8cfe74d98b81d78c20ae6ece90 |
| single_admin_invite_audit | 20261207040903 | a680095c97b96c2f4c926a1d3143e1aa26447812407a25387a92e10714996af |
| admin_profile_management | 20261207041608 | 53e83ff928fc838b384e5cefc73b423c7f8b7f7f54cf18604812a0d6a5047a51 |
| session_cutoff | 20261207042031 | 38fa0736622d120b4e9f9721f28dff789a0893c4e7170018519c4eb677e083dd |
| invite_session_binding | 20261208032138 | 867cf266036296e542a454f4624bc0db4327d5713aed43168f15ae81861557c9 |

Equivalência do histórico normalizado confirmada, não prova ausência de alterações posteriores no catálogo. Nenhuma reaplicação ou reparo.

### Catálogo e privilégios

Três tabelas públicas lcm_profiles, lcm_access_audit e lcm_invite_attempts: RLS habilitada (não FORCE RLS), authenticated SELECT concedido sujeito às respectivas políticas, nenhum INSERT/UPDATE/DELETE ou privilégios adicionais TRUNCATE/REFERENCES/TRIGGER de tabela para authenticated; nenhum INSERT/UPDATE/REFERENCES de coluna; anon sem acesso de tabela ou coluna nos privilégios examinados. As três políticas são permissivas SELECT para authenticated, não PUBLIC nem anon. service_role SELECT em profiles/invite_attempts, não access_audit; não interpretar como restrição completa de papel privilegiado. lcm_private com USAGE para authenticated/service_role e sem USAGE para anon. Exposição Data API e privilégios de owner/memberships do conjunto de papéis hospedados não integralmente auditados.

15 funções LCM identificadas; todas sem EXECUTE de PUBLIC ou anon e com search_path explicitamente vazio. Seis SECURITY DEFINER no esquema privado; oito funções públicas SECURITY INVOKER e uma função privada SECURITY INVOKER. Cinco rotinas públicas de convite (reserve/complete/fail e duas v2) continuam executáveis por service_role, não por authenticated/anon. A disponibilidade dos RPCs técnicos não prova que o endpoint Worker de convites esteja habilitado ou bloqueado. Não chamar RPC de convite. Confirmar no painel/versão Worker DEV antes de declarar bloqueio efetivo verificado.

Índice lcm_single_administrator presente, unique/valid/ready=true. Consulta agregada at_most_one_admin=true, one_active_admin=true: exatamente um administrador ativo. Dois gatilhos lcm_audit_profile e lcm_profile_session_cutoff habilitados (O). Dez colunas Auth necessárias presentes, incluindo sessions.refreshed_at timestamp sem timezone e sessions.created_at/not_after timestamptz, users.deleted_at/banned_until timestamptz, session/user IDs UUID e aal_level. Nenhum dado individual retornado.

Seis papéis técnicos do sandbox consultados: nenhum encontrado; esquemas experimentais lcm_content_reservation, lcm_review_queue, lcm_admin_drafts ausentes; lcm_private presente. Coerente com não implantação do candidato. Não provisionar papéis.

Fingerprints de catálogo observados, ainda sem comparação de reconstrução independente:
- índice único: abeb8f41abb841a5fc9d4b954fa9bddcee610260196225f6f2aee1b2c6b16470
- gatilho auditoria: 11a1ac53ab1cd6c4baffde59620dab65bf842258811d2a7d6d479e147dc8c048
- gatilho corte: 43556c89276b4c4568e7147e5b48cbfb5bc917d5e1203b76699482c98d089431
- política audit/admin e invite/admin: a4e65d1a9dbf45d9dd70fce6c715bc0a5375b73712056123db9e8dd69a33b983
- política profile_read: 7ef851986e139edcd82c2105ec4d3c195f042a129113daa5157553afeb4738cd

### Security Advisor

Um aviso WARN: auth_leaked_password_protection (Leaked Password Protection Disabled). Recomendação: avaliar disponibilidade/configuração antes de eventual autorização de alteração. https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection . Nenhuma alteração realizada. O Advisor não substitui auditoria de segurança.

## Cloudflare e configuração Auth

Não há conector Cloudflare disponível na sessão; busca no catálogo de plugins não encontrou integração pertinente. Tentativa de leitura do endpoint DEV conhecido https://lcm-eceme-dev.guigrigoli.workers.dev/ não retornou página acessível pela ferramenta. Não inferir Access ativo, inativo, Worker indisponível ou bloqueio de convites a partir disso. Não foi feita consulta autenticada de configuração Cloudflare; E08–E10 permanecem não verificados. Evidências solicitadas do painel DEV, com valores de secrets, tokens, e-mails de políticas e identificadores pessoais ocultados: Worker > Deployments (versão/tráfego), Settings (bindings, apenas nome/tipo), Domains & Routes, Zero Trust > Access > Applications (aplicação DEV, política e requisitos sem identidades), Hyperdrive (configuração se existir, cache e TLS sem DSN).

A integração Supabase disponível não expõe consulta específica à configuração completa de Auth ou backup. E07 exige evidências de algoritmo/issuer/TTL, MFA, duração/ociosidade/sessão única e configuração de logout; E11 exige evidência documental de backup/reversão, sem restauração/criação. Não requisitar segredos. Não considerar colunas de sessão prova de configuração MFA ou de eficácia da revogação.

## Matriz de situação

| Item | Situação |
|---|---|
| E01 identidade | confirmado |
| E02 histórico | confirmado (hash normalizado 5/5) |
| E03 catálogo/RLS/ACL | parcial: verificações acima confirmadas; equivalência semântica e exposição completas pendentes |
| E04 estrutura Auth | confirmado (10/10 colunas) |
| E05 administrador único | confirmado |
| E06 papéis técnicos | ausência confirmada; viabilidade/provisionamento não avaliados |
| E07 política Auth | não verificado, aviso Advisor registrado |
| E08 Worker/rotas | não verificado |
| E09 Access | não verificado |
| E10 Hyperdrive | não verificado |
| E11 recuperação | não verificado |
| E12 consolidação | parcial |

G04 permanece parcial; G01–G03 e G05–G10 permanecem pendentes institucionalmente. Não iniciar 03G.7F em ambiente hospedado antes de resolver evidências e obter autorização específica. Nenhuma conclusão de auditoria de PROD. Próximos passos: evidências documentais de painel, comparação de fingerprints sobre baseline descartável e avaliação do aviso, mantendo configurações intactas. Revisão independente permanece obrigatória.

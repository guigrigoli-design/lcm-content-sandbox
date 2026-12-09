# Relatório de homologação dos Rulesets — 8 de dezembro de 2026

Escopo: exclusivamente o sandbox público guigrigoli-design/lcm-content-sandbox, ID 1489289295. Nenhuma instalação de App, credencial real, alteração de regra ou ambiente hospedado autorizada. Base auditada: 9d4ebb5a1c240b54c37774db2190ed659a1b0ec9. Código institucional permaneceu em 1d04d278528f770bf098d28b4e778600e14f3c6b na consulta.

## Configuração observada pela API
- Ruleset 29073036 ativo, alvo default (main), sem bypass; deletion, non_fast_forward, pull_request, required_status_checks. Checks sandbox-core e sandbox-journal, integration_id 15368, strict=true; aprovações exigidas=0, dismiss stale=true, last push approval=false, resolução de conversas=true.
- Ruleset 29074589 ativo, alvo default, somente update, único bypass do tipo User 247380401 (guigrigoli-design, conforme interface), modo pull_request.
- main protected=true. A configuração restringe a identidade, não prova presença humana nem impede um token que atue como essa identidade. Sem prova prática de negativa para a futura App.

## Evidências
| Controle | Resultado | Evidência |
|---|---|---|
| Branch e PR | Comprovado | PRs #2, #3, #4 criadas |
| CI positiva | Comprovado | #2 head 6fed119a9ff6; runs 48219132091 e 48219111607: ambos jobs success |
| Checks pendentes | Observado, não isolado | Estado blocked durante CI; sem tentativa de merge nesse instante |
| CI negativa | Comprovado | #3 head 38a7f3633eac; runs 48219136618 e 48219115457: core failure intencional, journal success; tentativa API HTTP 405: Required status check "sandbox-core" is failing. Main não alterada |
| Merge autorizado | Comprovado | #2 merged_by guigrigoli-design, merge 9d4ebb5a1c24; UI apresentou bypass explícito; cinco checks aprovados, apenas docs/probes/ruleset-positive.md adicionado |
| Base desatualizada | Bloqueio comprovado, causa não isolada | #4 head 04d21de3e7ec, 1 ahead / 2 behind à época; runs 48221736425 e 48221730775 ambos jobs success; estado behind; tentativa API HTTP 405: 2 of 2 required status checks are expected. Main não alterada |
| Revisão independente | Pendente | Aprovações=0 |
| Negativa App antes/depois de aprovação | Pendente | Não há teste com token próprio da App |

Links: [PR 2](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/2), [PR 3](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/3), [PR 4](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/4). Evidências de CI: https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/48219132091 ; https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/48219136618 ; https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/48221736425 . Mensagens HTTP registradas na execução anterior; reconsulta atual confirmou estados e conclusões, não repetiu tentativas de merge. PRs #3 e #4 permanecem abertas sem merge; preservar branches até encerramento autorizado.

## Parecer
Homologação parcial: CI negativa e merge autorizado comprovados; base desatualizada bloqueada sem atribuição exclusiva da causa; controle de identidade da futura App, aprovação obrigatória e custódia de credenciais ainda pendentes. Não autorizar instalação real nesta fase. Não confundir permissão de escrita da App com autorização para merge, nem bypass do segundo ruleset com dispensa dos checks do primeiro. Nenhum teste foi feito em main institucional ou Cloudflare/Supabase.

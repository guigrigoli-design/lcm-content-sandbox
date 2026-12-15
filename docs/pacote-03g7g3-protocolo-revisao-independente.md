# 03G.7G.3 — Protocolo atualizado de revisão independente

**Situação:** candidato experimental homologado; revisão independente pendente; implantação bloqueada.

## 1. Objeto e cadeia de custódia

Repositório guigrigoli-design/lcm-content-sandbox (ID 1489289295), PR 118, commit imutável `b9dbcbe10d38f9f93cae9580f27a8c4ae8094d5e`. O manifesto docs/03g7g3-review-candidate.json identifica o candidato, o conjunto incremental e o baseline herdado. Comparação com 03G.7A (`7c80fe924c378e84a9ff32c65c9350c462788e4e`): 78 commits, 57 arquivos, zero commits atrás; 57 blobs fixados, além dos 45 artefatos herdados (26 críticos, 14 SQL, cinco fixtures). A comparação com main (369 commits à frente) devolveu 300 arquivos, limite da API; não tratar essa listagem como exaustiva. A identidade do commit fixa a árvore Git completa, mas não implica revisão integral de todos os arquivos anteriores. O manifesto antigo e seus objetos permanecem intocados.

Candidato do site institucional, separado e não integrado: guigrigoli-design/lcm-eceme PR 29, `0b674180eadf2b8ccabd66192029bda567bc136a`, 11 commits/27 arquivos em relação a main `1d04d278528f770bf098d28b4e778600e14f3c6b`. Nenhuma alteração nesses repositórios principais. O segundo revisor deve inspecionar ambos os candidatos nos limites aplicáveis; não confundir a árvore do sandbox com um pacote de implantação do site.

## 2. Evidências de CI do candidato

- CI histórica: https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49598627673 — 4/4 jobs aprovados, 632/632 núcleo, 146/146 PostgreSQL, 5/5 HTTP.
- CI integrada: https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49598627659 — 1/1 job aprovado, 123/123 testes incrementais (sobrepostos aos anteriores, não somar como testes únicos).
- Marcadores observados em linhas de resultado efetivas: PRIVATE_BROWSER_WORKER_PG_OK, EIGHT_COMPONENT_SUSPENSION_OK, WORKER_PG_TRANSPORT_OK, WORKER_PG_WRITES_OK, PERSISTENT_HTTP_UI_OK, JWT_CRYPTO_WORKERD, ACCESS_CRYPTO_WORKERD.
- Consultar jobs e logs pelos IDs fixados no manifesto; conferir head SHA, conclusão, marcadores produzidos pelo teste, não somente comandos grep.

## 3. Roteiro para o segundo revisor

| ID | Verificação independente | Critério de aceite |
|---|---|---|
| R01 | Identidade dos candidatos e diferenças | SHAs exatos, revisar delta de 57 arquivos e baseline herdado, registrar limites do inventário |
| R02 | Integridade | 102 blobs fixados e manifesto histórico íntegros; nenhum arquivo experimental promovido por omissão |
| R03 | Evidências automatizadas | Validar os cinco jobs no commit fixado e sete marcadores, sem inferir execução hospedada |
| R04 | Identidade criptográfica e sessão | Verificar emissores/audiências, política estrita de JWT/JWKS, AAL2, identidade viva, falhas fechadas e término de sessão |
| R05 | Vinculação e autoridade | Correspondência única e explícita, impossibilidade de cruzar titulares, segregação de competência e vigência/revogação de grants |
| R06 | Persistência e privilégios | RLS/ACL, leitores distintos, índices de unicidade, histórico, ausência de poderes de cliente e ressalvas de owner |
| R07 | Cadeia de leitura | Chromium–workerd–PG com dois JWTs assinados, registro real descartável, downgrade AAL, bloqueio de escrita e descarte local |
| R08 | Integridade transacional e suspensão | Ensaios separados de gravação/recibo; oito rollbacks e commit conjunto, preservação dos registros; sem alegar atomicidade remota |
| R09 | Distribuição e isolamento | Três ativos privados pinados, sem fallback, sem exposição de fixture/SQL/relatórios, sem execução do pipeline PROD |
| R10 | Auditoria DEV | Histórico 5/5 e catálogo 21/21; reconhecer E03/E12 parciais e E07–E11 não verificados |
| R11 | Pendências de governança e infraestrutura | Identificar riscos, responsável proposto (sem designação automática), condições de correção e evidências futuras |
| R12 | Conclusão | Parecer explícito sobre o candidato de sandbox, ressalvas e recomendação de continuidade; não autoriza DEV/PROD |

### Procedimento seguro

1. Usar conta autorizada, independente do desenvolvimento. Ler os links dos candidatos e CI. Não criar token novo nem ampliar permissões para esta revisão.
2. Usar cópia de trabalho separada do sandbox, conferir `git rev-parse HEAD` no SHA do candidato e examinar `git diff --stat 7c80fe924c378e84a9ff32c65c9350c462788e4e b9dbcbe10d38f9f93cae9580f27a8c4ae8094d5e` e `git diff --name-status` entre os mesmos SHAs. Examinar alterações anteriores conforme escopo da revisão anterior; registrar os limites. Não executar scripts de implantação ou pipelines autenticados do repositório institucional.
3. O pacote documental posterior contém o teste `node --test tests/review-candidate-manifest.test.cjs`, que lê somente arquivos locais, verifica os 102 blobs e o manifesto histórico. Executá-lo na branch de revisão após conferir que esta acrescenta apenas documentação e o teste de integridade. Não confundir a CI dessa branch com a CI do candidato. Não requer credenciais reais, DB ou rede.
4. Reproduções dinâmicas são opcionais e devem ocorrer somente em CI descartável autorizada, com os gates de repositório, porta, banco e modo local preservados. Preferir logs existentes. Proibido adaptar scripts locais para atingir o Supabase DEV ou PROD. Não realizar merges, alterações Auth/Access/DNS/Hyperdrive, migrações ou publicação.
5. Registrar cada R01–R12 como CONFORME / DIVERGENTE / NÃO VERIFICADO / NÃO APLICÁVEL (com justificativa). Uma divergência material ou verificação obrigatória ausente impede aceite. Se houver mudança de qualquer blob do candidato, revisar a diferença e emitir novo parecer associado ao novo SHA. Não reutilizar aprovação de versão anterior por presunção.

## 4. Formulário de parecer (preenchimento exclusivo do revisor)

- Revisor e identificação institucional (registrar no canal autorizado, não incluir dado pessoal desnecessário em Git):
- Data UTC:
- Candidato sandbox: b9dbcbe10d38f9f93cae9580f27a8c4ae8094d5e
- Candidato site: 0b674180eadf2b8ccabd66192029bda567bc136a
- Manifesto / commit documental efetivamente consultado:
- Evidências consultadas e verificações reproduzidas:
- R01–R12: resultado, evidência, justificativa de ressalvas.
- Achados: identificação, gravidade, impacto, reprodução, proposta de tratamento.
- Pendências institucionais e condições de prosseguimento:
- Conclusão de sandbox: APROVADO / APROVADO COM RESSALVAS NÃO IMPEDITIVAS / NÃO APROVADO / INCONCLUSIVO.
- Declaração de independência e confirmação pelo revisor em canal institucional autorizado.

A conclusão de sandbox não é autorização de implantação, nem aprovação das condições hospedadas. Nenhum campo foi preenchido ou aprovado em nome do revisor.

## 5. Portões de implantação

G01: emissores, audiência, JWKS e configuração efetiva. G02: autoridade humana, emissão e revogação transacional/auditável. G03: provedor institucional de término de sessão e refresh. G04: auditoria DEV parcial, completar E03/E12 e E07–E11 (Auth, Worker/rotas, Access, Hyperdrive, backup), avaliar alerta de senhas comprometidas. G05: TLS, cache, pooling, identidades técnicas e isolamento real. G06: reconciliar validador compartilhado, integrar seletivamente ao site e verificar distribuição pública. G07: migrações institucionais específicas, backup, drenagem, suspensão e autorização. G08: cadeia descartável de leitura aprovada, mas cadeia hospedada, revogação concorrente no Worker e escrita transacional ainda pendentes. G09: parecer independente associado aos SHAs. G10: autorização explícita e específica de implantação, sem aprovação implícita.

Nenhum portão tem aceite hospedado. A autorização existente limita-se à leitura DEV. O protocolo não autoriza PROD, mudanças de configuração, usuários, convites, migrações, merge ou implantação. Próximo 03G.7H: preparação documental de critérios de avanço e procedimentos condicionados, após homologação desta PR documental; não executar a implantação nem dispensar revisão independente.

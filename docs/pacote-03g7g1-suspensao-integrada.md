# 03G.7G.1 — Suspensão conjunta estendida

Base PR 116, 8bbffc301bb5896deb609c5c7c2f0f2aa2c6af3d. CI 49596345691, quatro grupos aprovados: 631/631 núcleo, 143/143 integração PostgreSQL, 5/5 HTTP. Ensaio da cadeia privada persistente aprovado, marcador PERSISTENT_HTTP_UI_OK do ensaio histórico também presente (não é navegador da nova fronteira). Escopo: exclusivamente descartável.

## Ordem de suspensão

O novo extended.cjs compõe o passo authority-registry (revogação dos dois leitores de vínculos e grants) antes dos sete passos fixados em 03G.7A:
1. authority-registry
2. distributed-checkpoint
3. mandate-supervision
4. mandate-continuity
5. shared-queue
6. review-recovery
7. review-mandate
8. preview-increment

A função retorna texto SQL para execução pelo instalador de ensaio dentro de uma única transação; não é conexão, migração hospedada, deploy ou ferramenta de administração. Não modifica plan.cjs, os sete scripts, o teste histórico ou o workflow fixados no manifesto anterior. Preserva os gates de banco descartável, marcador e advisory lock; o novo script também verifica porta 5432. A revogação dos leitores precede a suspensão dos serviços editoriais no texto transacional; os efeitos tornam-se visíveis em conjunto no commit, não sequencialmente para outros clientes. Antes de uma suspensão hospedada seria necessário bloquear novas requisições, drenar conexões, verificar transações em voo e autorizar o procedimento. A suspensão SQL não cancela por si só consultas iniciadas anteriormente nem revoga credenciais Auth/Access.

## Ensaio

O teste extended-suspension-pg.cjs envolve o teste histórico sem alterar seu código. Restaura unicamente os dois privilégios EXECUTE e USAGE retirados anteriormente no registro descartável, em transação protegida. Essa restauração é fixture, não procedimento institucional de retomada; não reativa registros revogados. Captura ACL efetiva dos 11 papéis examinados e conteúdo integral das três tabelas sintéticas, sem divulgar linhas nos logs. Primeiro força rollback logo após suspensão do registro. Em seguida, o wrapper antepõe o passo de registro a cada prefixo dos sete passos históricos, preservando a verificação de ACL e conteúdo em todos os limites. Os casos de banco errado, marcador ausente, lock concorrente e erro após cada etapa devem manter o estado. O commit conjunto só é aceito para o corpo completo. O teste histórico continua a verificar a retirada dos entrypoints editoriais, preservação de conteúdo, decisões, recibos, mandatos, perfis institucionais e políticas de origem. O teste novo verifica que, após o commit, os dois leitores não têm USAGE/EXECUTE e que todos os registros e revogações persistem; não pode haver acesso direto, CREATE ou membership no proprietário. O finally volta a suspender os leitores em caso de falha. Marcador EIGHT_COMPONENT_SUSPENSION_OK depende da aprovação dos oito cenários de interrupção e do commit conjunto. Um teste offline confere ordem, composição e blob do novo script. CI pendente.

## Portões

03G.7G.2 deverá tratar a cadeia navegador–workerd–PostgreSQL persistente em um mesmo ensaio descartável, com verificação das duas credenciais, revogação durante consulta e exclusão de ativos. 03G.7G.3: consolidar hashes, evidências e protocolo do segundo revisor. G08 continua parcial; G09 não concluído. E07–E11, autoridade humana, provedores hospedados, migrações institucionais, TLS/cache/Hyperdrive e autorização de escrita permanecem pendentes. A ordem candidata não é autorização para suspensão remota. Nenhum acesso/alteração DEV ou PROD, merge, deploy, usuário, convite ou pipeline institucional executado neste incremento.

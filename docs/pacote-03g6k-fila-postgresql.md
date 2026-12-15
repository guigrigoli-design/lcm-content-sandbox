# 03G.6K — Fila compartilhada em PostgreSQL descartável

Base: PR 89, commit 8f7df194667e92db8dcf6e4db8a55a0f873b0d3b. Candidato isolado, sem alteração de migrações institucionais, configuração hospedada, contas ou distribuição.

## Fronteira de acesso

O instalador exige o banco lcm_local_increment, marcador rehearsal, lock de instalação e um login independente lcm_queue_login sem privilégios elevados, associação a papéis ou acesso direto a tabelas sensíveis. O login recebe somente USAGE no esquema da fila e EXECUTE na função scoped_queue(uuid,uuid,text,text), que exige transação read-only e restringe o resultado à identidade/sessão e perfil fornecidos pelo servidor confiável.

A consulta única valida a sessão AAL2 de ambos os participantes, atribuição ativa, mandato não revogado dentro da vigência, revisão HEAD, versão corrente e evidência da proposta. Retorna metadados mínimos ao adaptador (sem conteúdo integral, resumo do conteúdo, decisão detalhada, tentativa ou comprovante). Os títulos são rótulos genéricos do tipo e versão; não são títulos editoriais. O adaptador 03G.6J realiza a projeção final e revalida identidade e HEAD. O serviço de decisão e o de recuperação continuam independentes. O login técnico não autentica usuários finais por si: o resolvedor de identidade é uma fronteira confiável, não uma entrada do cliente.

## Ensaio e evidência

O módulo tests/integration/shared-queue-pg.cjs é chamado pela sequência incremental real em tests/integration/local-pg.test.cjs no trabalho sandbox-real-driver. Usa o PostgreSQL 17 descartável e os participantes sintéticos existentes. Os sete subtestes verificam instalação/rollback, privilégios e transação read-only, projeção por sessão, MFA/atribuição/HEAD, visibilidade de revogação entre conexões, decisão e recuperação reais e suspensão isolada. A CI deve confirmar os quatro trabalhos antes de encerrar a homologação.

## Limites

Não ampliar a política RLS de perfis nesta etapa: apenas propostas editoriais com designação atual elegível podem ser vistas, inclusive pelo autor. Propostas sem designação ou após expiração/revogação não são mostradas por este leitor. Consultas por autores fora desse escopo exigem contrato próprio. Uma leitura MVCC pode observar a autorização anterior a um commit concorrente; uma nova leitura revalida, e a escrita continua sob os locks e controles transacionais já testados. A recuperação entre sessões, a paginação, títulos reais, persistência distribuída, a identidade institucional real e a implantação DEV continuam pendentes. O limite de 500 registros impede truncamento silencioso; o adaptador final limita 100.

## Suspensão

Executar suspend.sql apenas no ensaio com o mesmo marcador de transação para revogar EXECUTE e USAGE desse login. Não apaga propostas, decisões, mandatos ou recibos, nem altera o serviço de nomeação. Não mesclar nem implantar sem autorização. A revisão independente permanece necessária.

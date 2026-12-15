# 03G.6M — Supervisão administrativa de designações

Base: PR 91, commit 442a0f304d7d4abc798ea7df74976a3fd8949ffc. Ensaio exclusivamente em PostgreSQL descartável, sem alteração de migrações institucionais, contas, RLS, ambientes hospedados ou distribuição.

## Contrato

A função supervision_page é um inventário global de metadados das propostas editoriais do sandbox, exclusivamente para o emissor técnico lcm_nomination_login em transação READ ONLY. Não é uma ampliação da fila de autor/revisor, nem uma autorização de leitura institucional para usuários finais. O instalador exige banco lcm_local_increment, marcador rehearsal e bloqueio de instalação. Não concede acesso direto a tabelas, novos papéis ou poderes de gravação. O leitor local valida destino, privilégios, formato da resposta e HEAD antes e depois da consulta.

A página é ordenada por identificador de proposta, com cursor exclusivo e limite de 1 a 50. Cada página tem sua própria fotografia MVCC, data de referência e contagens; não existe fotografia global consistente entre páginas. Novas inserções ou alterações concorrentes podem exigir reiniciar a consulta.

## Dimensões

- Designação: unassigned, revoked, expired, not_yet_valid, ineligible, expiring ou active. O estado vigente verifica participantes, AAL2, atribuição, evidência, versão e HEAD. Considera-se próxima da expiração a designação elegível com até 120 segundos restantes, parâmetro provisório do ensaio.
- Editorial: undecided ou decided, independentemente da designação. Decisão definitiva não volta à fila de pendências.
- Registro transacional: recorded, decision_without_receipt ou not_observed. A existência de comprovante no banco não prova recebimento pelo navegador. A confirmação local está explicitamente marcada not_assessed; ausência não autoriza reenvio.
- Sucessão: quantidade de renovações registradas pela função 03G.6L. A consulta não retorna conteúdo, títulos reais, atores, sessões, tentativas, tokens, identificadores de decisões ou seus motivos.

O modelo de apresentação separa atenção administrativa, revisão em curso e decisões definitivas. Contagens são somente da página. Não há botões de ação ou rotas HTTP.

## Evidência e suspensão

O módulo tests/integration/mandate-supervision-pg.cjs é chamado na sequência de integração PostgreSQL já existente. Oito subtestes cobrem instalação/rollback, privilégios, paginação, minimização, estados administrativos, perda de elegibilidade, finalização editorial, visibilidade do commit e suspensão. A aprovação depende dos quatro grupos de CI.

O arquivo suspend.sql revoga somente a execução da nova função, preservando as evidências e as competências anteriores. Não mesclar ou publicar sem autorização.

## Limites

A interface visual, a autenticação institucional do emissor, o vínculo humano de responsabilidade, a governança do acesso global e a conciliação de referências locais não estão implementados. O estado not_observed não significa operação interrompida; não há como distinguir globalmente uma tentativa nunca iniciada de uma tentativa local ainda sem confirmação. A função não altera designações, decisões ou permissões. O limite de 120 segundos e a política de acesso global são escolhas provisórias para o sandbox, sujeitas à revisão independente.

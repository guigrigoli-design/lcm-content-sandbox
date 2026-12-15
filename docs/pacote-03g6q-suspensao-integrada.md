# 03G.6Q — Suspensão integrada do ciclo 03G.6

Base: PR 95, commit 1800a63cdc04da405e02b5348860e35ea26b05ab. A CI anterior aprovou os quatro grupos. Este pacote não modifica os seis scripts de suspensão existentes, nem instala ou suspende serviços hospedados.

## Ordem e limites

O módulo integrated-suspension/plan.cjs compõe os corpos SQL existentes na ordem M, L, K, F, E, D: supervisão, continuidade, fila compartilhada, recuperação, designações e prévia. Não abre conexões, não inicia transação e não é ferramenta de implantação. A transação é conduzida exclusivamente pelo instalador do ensaio descartável lcm_local_increment, com marcador rehearsal e trava (306,614). A suspensão não é uma remoção de schema ou restauração de backup.

## Ensaio integrado

Os subtestes anteriores de K, L e M continuam verificando a suspensão individual. Após encerramento dos pools e antes do novo ensaio, o harness restaura somente os quatro EXECUTE e um USAGE removidos por esses três subtestes, sob o mesmo marcador de ensaio. Essa restauração é uma fixture, não um procedimento autorizado de reativação. A matriz de privilégios é verificada antes da suspensão integral: cinco papéis com acesso a funções, 11 entradas operacionais ao todo, nenhum acesso direto às tabelas privadas. Provas de leitura usam conexões descartadas antes da suspensão.

A sequência integrada testa:

1. Estado inicial com seis componentes ativos, evidências não vazias e consultas reais de prévia, fila, supervisão, histórico e sucessão.
2. Rejeição de banco incorreto, ausência do marcador e disputa pela trava do instalador.
3. Falha injetada após cada uma das seis fronteiras: todo prefixo deve ser revertido, inclusive ACL e políticas; dados devem permanecer idênticos.
4. Suspensão conjunta confirmada: nenhuma função incremental executável e nenhum USAGE/CREATE nos três esquemas privados pelos nove papéis inspecionados, nenhum acesso direto às tabelas privadas e às tabelas institucionais selecionadas pelos logins técnicos. Acesso real negado por SQLSTATE 42501 em cada entrada (inclusive assess anterior). O caminho de prévia retorna PREVIEW_UNAVAILABLE.
5. Comparação integral de todas as tabelas privadas, perfis, auditoria de acesso, índice do administrador único, contagem de tentativas de convite e rotinas institucionais. Remoção apenas das duas políticas adicionais de perfis. Mantém os grants de Auth preexistentes do proprietário sem login e os vínculos de papéis anteriores; não afirma revogação global de toda permissão do banco.
6. Reinstalação silenciosa continua bloqueada.

O ensaio drena os pools de teste, verifica conexões operacionais e usa novas conexões curtas para as provas. Não demonstra orquestração de drenagem em Workers, pools hospedados, revogação de sessões institucionais nem interrupção de uma transação remota em curso. Não executa failover, restauração de backup ou reativação. A suspensão é definitiva no ensaio até descarte do banco. Não executar esses corpos em DEV.

## Validação

A suíte de núcleo acrescenta verificação estática da ordem, composição exata e ausência de exclusão das estruturas. A integração é executada em PostgreSQL 17 pela CI sandbox-real-driver. A aprovação depende dos resultados dos quatro grupos.

## Próxima etapa

Preparar o contrato de identidade institucional e o roteiro de auditoria somente leitura de DEV. A revisão independente, autorização específica, migrações próprias para DEV e testes cruzados do site continuam como portões. Nenhuma alteração a main, DEV, PROD, usuários ou convites.

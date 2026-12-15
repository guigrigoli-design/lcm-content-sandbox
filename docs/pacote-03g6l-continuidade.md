# 03G.6L — Continuidade das designações em PostgreSQL descartável

Base: PR 90, commit 796f3fc163f0211f9b343f55c654628267dc97f9. Candidato restrito ao sandbox; nenhuma migração institucional, conta, configuração de ambiente hospedado ou implantação alterada.

## Contrato

A operação explícita renew_mandate pertence ao emissor técnico já autorizado. Exige proposta, designação anterior esperada, sessão do revisor, HEAD, prazo entre 1 e 3600 segundos e motivo padronizado: expired, session_replaced ou interrupted. A primeira opção exige expiração; a segunda, sessão diferente; a terceira, a mesma sessão. A função reutiliza o bloqueio da proposta, a retirada e a nomeação vigentes. Se houver decisão definitiva, bloqueia. A designação anterior precisa existir e ainda não ter sido revogada. Uma falha na nova nomeação reverte a retirada e a inserção de sucessão.

A nova designação exige validação do conteúdo, atribuição, sessões AAL2 de ambos os participantes e revisão do repositório. Gera identificador e vínculo de autorização novos. A tentativa anterior não constitui autorização de reenvio. O serviço existente de decisões mantém unicidade por proposta. Uma decisão que venceu a disputa pelo bloqueio impede a renovação; se a renovação vencer, a autorização antiga não permite decidir. Não há reexecução automática.

A tabela mandate_successions preserva o vínculo entre as designações, o motivo, o instante e a identidade técnica do emissor, sem acesso direto pelos logins operacionais. A função renewal_status permite ao emissor consultar a sucessão em transação read-only, inclusive após resposta ambígua. Ausência de registro não autoriza nova tentativa. Não retorna sessão, conteúdo ou decisão.

## Ensaio e reversão

O módulo tests/integration/mandate-continuity-pg.cjs é chamado na sequência PostgreSQL descartável já existente. Nove subtestes verificam instalação e rollback, segregação de privilégios, falha da nova designação, expiração, invalidação da tentativa antiga, nova sessão, concorrência de renovação, disputa com a decisão e leitura antes/depois do commit com suspensão.

O instalador e o procedimento de suspensão exigem banco lcm_local_increment, marcador rehearsal e bloqueio de instalação. A suspensão revoga apenas EXECUTE nas novas funções, preserva a tabela de sucessões e não revoga a competência anterior de nomeação. Não executar em ambiente institucional.

## Limites

A renovação não substitui as rotinas existentes de retirada e nova nomeação; o histórico de sucessão registra somente operações realizadas pela nova função. Designações já revogadas continuam sujeitas ao procedimento anterior. A sessão original do autor deve permanecer válida; sua substituição exige outro contrato. Não há inventário geral de propostas órfãs, interface para emissor, gestão institucional de identidade, reconciliação distribuída de reservas locais ou persistência de todas as tentativas que nunca chegaram ao banco. Uma referência local antiga é preservada, mas o banco não conhece identificadores de tentativas nunca registradas. A proteção contra uso do vínculo antigo não equivale a impedir o uso literal de todo UUID anteriormente gerado fora do banco. O ensaio de interrupção não é recuperação de dados locais perdidos. O leitor da fila continua restrito a designações vigentes.

A CI deve confirmar os quatro grupos; revisão independente, merge e publicação continuam condicionados a autorização.

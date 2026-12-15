# 03G.6V — Checkpoints operacionais distribuídos

Base PR 100, 9f50e19b96b11bcf25ac4ba0fab45d960a3240e7 (quatro grupos de CI aprovados). PostgreSQL permanece autoridade única. Não há novo serviço hospedado ou Durable Object.

## Protocolo

1. distributed_view: mesma validação de mandato e conteúdo, sob a ordem de locks de review-mandate.
2. reserve_distributed: grava tentativa UUID v4 e binding da versão conferida; uma reserva por mandato e tentativa globalmente única nesta tabela.
3. claim_distributed: transação separada, vinculada ao mesmo ator/sessão/HEAD/mandato/binding e decisão/motivo. Somente reserved pode virar claimed. O serviço gera prova aleatória de 256 bits em memória, persiste apenas SHA-256 da prova e só prossegue após commit confirmado.
4. record_distributed: verifica prova, reivindicação, identidade vigente e binding; assess_recorded registra decisão e recibo na mesma transação que muda o checkpoint para recorded. O caminho legado direto assess_recorded perde EXECUTE do assessor enquanto este incremento estiver instalado. A função interna continua usada pelo proprietário sem login.
5. distributed_status: login de recibo, somente leitura, revisão de escopo atual; retorna reserved, claimed, recorded ou not_observed, referência da tentativa quando disponível, mayRetry=false. Consulta existente recover_receipt confirma o resultado; não expõe prova, hash ou conteúdo.

Um claim confirmado e abandonado não pode ser reivindicado novamente pelo adaptador. A prova permanece no único processo que recebeu confirmação; não é enviada ao navegador nem disponibilizada por consulta. Se a transação final abortar, a reivindicação permanece. **Limite:** uma prova ainda possuída por um serviço confiável poderia ser reapresentada ao SQL após rollback; a garantia de não reenvio nesse caso depende do adaptador, que descarta a prova e não repete chamadas. Não afirmar entrega exatamente uma vez; a decisão e o recibo continuam únicos no banco. Não há procedimento de reabertura automática, limpeza ou retomada de claim. Uma reserva não reivindicada pode ser usada para a primeira decisão explícita após revalidação, nunca por rotina automática. A permanência de uma reserva não é garantia de que se pode repetir uma gravação. A renovação de mandato requer o fluxo institucional existente.

## Proteções e suspensão

SQL exclusivamente para lcm_local_increment com marcador rehearsal e trava do instalador. Tabela privada RLS, sem acesso direto dos logins operacionais, sem mudança nos perfis e RLS institucionais. Assessment mantém somente quatro novas entradas (view, reserve, claim, record); receipt mantém recuperação e status. Suspensão revoga as novas entradas e não restaura o caminho legado. Atualizada a composição integrada de seis para sete componentes, sem alterar o manifesto histórico 03G.6P. Os ensaios anteriores ocorrem antes da instalação do novo componente; suspensão final compara todos os registros e ACL, com falha injetada em sete fronteiras. Não é migração DEV.

## Testes

Sete subtestes PostgreSQL: instalação/rollback, segregação e bypass, concorrência em dois pools/serviços, perda da confirmação de claim, rollback da decisão, perda da confirmação de commit, isolamento de sessão/HEAD/mandato e tentativa. Verificação integral de suspensão inclui o novo componente. A CI nova é condição de homologação.

## Limites e próximos passos

O adaptador é Node/pg de teste; não está conectado ao Worker. O estado persistido é da tentativa operacional vinculada à sessão institucional, não uma sessão de login distribuída, nem logout persistente. O roteador 03G.6S e a interface Node continuam ensaios legados; não usar seus mapas voláteis em produção. Próximo incremento: integração da projeção de fila e do checkpoint persistente em um serviço sem estado, com revalidação autoritativa por comando, sem habilitar mutações do Worker antes de homologação. A definição de autoridade humana, provedores JWT reais, auditoria DEV, revisão independente, migrações específicas e autorização de implantação continuam pendentes. Sem alteração de ambientes, convites, usuários, main ou merge.

# 03G.6W — Serviço administrativo sem estado de sessão volátil

Base: PR 101, ddd96f8214e38bc9716a885175a4af0a10ee273a, 4/4 grupos, 115/115 integração PostgreSQL e 5/5 HTTP. Candidato exclusivo de sandbox.

## Serviço e autorização

stateless.cjs atende um comando por invocação, reconstruindo identidade e competência a partir do contrato 03G.6R, HEAD e autorização específica do provedor confiável. O provedor real ainda não existe. A autorização tem escopo exato de usuário/sessão/competência/HEAD/ação/página/proposta/mandato, id e vigência estáveis dentro da invocação. O adaptador recebe resolvedor vinculado ao bearer daquela invocação e revalida identidade, autorização e HEAD durante suas chamadas, antes da conclusão e antes de devolver dados. A fila real já confere o mandato, participantes, versão, sessão e revisão no PostgreSQL; a camada de serviço recusa qualquer linha fora desse escopo. Não há mapa de sessões, checkpoints locais, tombstones ou credenciais guardadas entre solicitações. Não se promete atomicidade da revalidação externa com o commit.

## Contrato experimental (distinto do protocolo de interface 03G.6T)

Entrada exclusiva {bearer,command}. Autor: list/mine (propostas de sua sessão, sem referências a revisor, mandato ou tentativa). Revisor: list/received e open/status/save/write/read, página received, com id e mandato. Listagem traz checkpoint not_observed, reserved, claimed ou recorded e tentativa quando visível. Propostas legadas decididas sem checkpoint ficam fora da fila de revisão. Projeção tem até 100 itens; consulta status de cada linha e verifica de novo metadados da fila antes de devolver. Não é snapshot atômico da fila e checkpoints; alterações concorrentes podem causar recusa conservadora e os estados são observações, não autorizações de escrita.

open retorna conteúdo validado e binding apenas se não decidido e sem checkpoint ou com reserva não reivindicada. save vincula binding e tentativa; write exige tentativa reservada e decisão/motivo explícitos (binding já persistido e conferido no claim). claimed/recorded não permitem nova gravação; read consulta comprovante somente da tentativa atual autorizada. Nenhuma tentativa é reenviada automaticamente; STATELESS_MUTATION_UNCONFIRMED indica que uma mutação pode ter ocorrido. Uma reserva sem claim não equivale à confirmação de que outra gravação pode ser repetida; somente primeira decisão explícita após revalidação, nunca retomada automática. Logout persistente, emissão de autorização e os demais quatro papéis permanecem bloqueados. Não conectar diretamente à interface/Worker anteriores: os formatos e o ciclo de interação diferem.

## Ensaios

Quatro subtestes reais em PostgreSQL descartável: isolamento autor/revisor, nova instância por comando e pools independentes com concorrência, perda de confirmação de claim com consulta e bloqueio de nova escrita, revogação/HEAD/MFA e supressão da resposta após perda de autorização. A fixture usa verificador de token sintético, leitura privilegiada somente no teste e grant sintético; as operações de fila, checkpoint e recibo são reais no banco descartável. Para testar fila depois do ensaio de suspensão individual 03G.6K, restaura apenas os dois privilégios do leitor sob gate de ensaio e os suspende novamente no finally. O teste integrado de sete componentes continua no final. Nenhuma alteração de SQL operacional ou esquema institucional.

## Limites e próximos portões

Este serviço é CommonJS/Node, não um Worker implantado; o adaptador usa pools PostgreSQL e a prova efêmera 03G.6V. Ainda faltam a fronteira HTTP correspondente ao novo contrato, UI de continuidade, gerenciamento distribuído de login/logout, transporte de banco adequado ao runtime, autorização humana formal, provedores JWT e autorização reais, auditoria DEV somente leitura, revisão independente e aprovação de migração/implantação. Não usar fixture em DEV/PROD. A CI deve ser aprovada antes da homologação.

Próxima etapa: ensaiar fronteira Fetch/HTTP e interface compatíveis com o checkpoint persistente, sem implantação.

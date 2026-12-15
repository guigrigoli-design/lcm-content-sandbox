# 03G.6Z — Gravações transacionais no runtime Workers (ensaio descartável)

Base PR 104, 55159740be512c0f58bccb8591bea96de008ff0a. CI corretiva 49550103188: 4/4 grupos, 122/122 testes de integração PostgreSQL, 5/5 HTTP, WORKER_PG_TRANSPORT_OK e PERSISTENT_HTTP_UI_OK. A validação do alias Hyperdrive local foi homologada.

## Escopo e controles

A fronteira Fetch de leitura 03G.6X/03G.6Y mantém save/write bloqueados, independentemente de opções adicionais. A nova factory createPersistentWriteRehearsalBoundary exige modo local-test, marcador 03g6z-local-only e origens loopback fixas nas portas 18769/18770. Somente o entrypoint de ensaio separado em tests/integration utiliza a factory. O marcador é configuração confiável do ensaio, não um fator de autenticação e não uma garantia de isolamento em ambiente hospedado. As configurações de Wrangler têm IDs Hyperdrive fictícios, não usam bindings remotos e desabilitam workers_dev e preview_urls. O runner injeta somente DSNs sintéticas loopback para lcm_local_increment e inicia exclusivamente wrangler dev --local. Não implantar essas configurações.

Mantidos o contrato estrito de mensagens, validação de origem/Host/Bearer, no-store, limites de corpo e resposta, identidade e autorização por comando, segregação dos logins e todas as travas PostgreSQL existentes. Não foi acrescentado SQL, não foram alteradas as funções de gravação existentes e não se autorizou nenhuma operação de execução/publicação de conteúdo. Uma decisão editorial não equivale à publicação.

A fronteira de gravação informa MUTATION_UNCONFIRMED, mayRetry=false, HTTP 409, quando qualquer erro ou resposta inválida ocorre após encaminhar uma reserva ou decisão ao serviço. Isso é deliberadamente conservador, mesmo quando o serviço recusou a operação antes de mutar o banco. Falhas de formato/origem antes do encaminhamento mantêm seus códigos próprios. Não há retry automático nem exposição de detalhes internos. A resposta não permite deduzir que não houve efeitos.

## Ensaio integrado

O runner inicia dois processos Wrangler independentes nas portas 18769 e 18770, com a mesma autoridade transacional PostgreSQL. A instância A é normal; a B contém quatro cenários fixos, identificados por UUIDs sintéticos de tentativa previamente definidos. A fixture intercepta exclusivamente o commit da função SQL de reserva/claim/registro indicada: confirma o commit e lança erro para simular perda de acknowledgement, ou efetua rollback antes do commit final. Não aceita SQL, modos de falha ou destinos arbitrários via HTTP. Esses cenários não são parte de um adaptador de produção.

1. Corrida de duas reservas e de duas decisões divergentes: somente uma reserva e uma decisão são confirmadas; comprovante corresponde à decisão vencedora.
2. Perda de confirmação da reserva: A observa reserved, nova reserva recusada, primeira decisão explícita permitida.
3. Perda de confirmação do claim: A observa claimed, decisão e comprovante inexistentes, novo write recusado.
4. Perda de confirmação do registro: A observa recorded e recupera exatamente um comprovante.
5. Rollback do registro: claimed permanece, sem decisão/recibo, novo write recusado.
6. Origem indevida, escopo de autor, binding incorreto, downgrade AAL e revogação: mutações não autorizadas bloqueadas.

Cada cenário consulta o estado persistente e, quando pertinente, conta decisões e recibos diretamente no PostgreSQL descartável. O marcador WORKER_PG_WRITES_OK só é emitido após os seis cenários e os quatro registros de injeção. O runner encerra os processos antes da suspensão integrada. Dois testes adicionais de núcleo cobrem os gates de ativação e a classificação de respostas ambíguas. A nova CI deve ser aprovada antes de considerar a integração homologada.

## Limites e próximos portões

Perda de acknowledgement e rollback são simulados de forma controlada no adaptador da fixture; não representam testes de desligamento real de datacenter, do pool gerenciado ou de interrupção física da rede. O Worker usa identidades e grants sintéticos, mas as operações de fila, mandato, checkpoint, decisão e recibo são funções SQL reais do banco descartável. Nenhuma conexão remota Hyperdrive, TLS, cache, autenticação criptográfica real ou logout institucional foi homologado. Persistem os limites documentados em 03G.6V relativos à prova efêmera; não se afirma entrega exatamente uma vez.

Próxima etapa recomendada: consolidar auditoria de ponta a ponta e matriz de portões de implantação DEV, verificar os provedores institucionais de identidade/autorização e preparar a auditoria somente leitura do ambiente, sujeita à autorização específica. Não avançar para alterações DEV/PROD, recursos hospedados, convites, usuários, main ou merge. A revisão independente permanece pendente.

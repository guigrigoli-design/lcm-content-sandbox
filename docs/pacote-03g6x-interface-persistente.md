# 03G.6X — Fronteira HTTP e interface de continuidade persistente

Base: PR 102, 0f2e62cbe895b8cdc4e3391c2e55299b7e1e8e63, quatro grupos de CI aprovados; 120/120 integração PostgreSQL e 5/5 HTTP.

## Implementação

http-protocol.cjs define comandos exatos e formas de resposta da revisão persistente, com conteúdo validado pelo validador canônico. Nenhuma identidade, credencial, prova de claim, parâmetro de papel ou flag de reenvio é aceita no corpo. A fronteira Node reutiliza o servidor loopback 03G.6T, com seleção fixa da interface e do contrato pelo servidor (servePersistentLocal), não pelo cliente. Mantém validação de host/origem, Bearer, limites de mensagens, no-store e CSP. Retorna MUTATION_UNCONFIRMED para falha após encaminhamento de save ou write, sem detalhes internos.

fetch-boundary.mjs usa Request/Response, streaming e o mesmo contrato para leitura local (list/open/status/read). Save/write continuam bloqueados nessa fronteira; não existe entrypoint hospedado nem binding PostgreSQL do Worker. Open do novo serviço consulta o checkpoint persistente, ao contrário do desk legado. A validação de identidade e autorização continua no serviço 03G.6W. Os testes Fetch são offline em Node, não novo ensaio workerd.

## Interface isolada

tools/admin-center/persistent reutiliza a identidade visual e CSS, sem alterar a interface legada. Exibe fila, conteúdo trilíngue, reserva explícita, confirmação de decisão separada e comprovante. A cada recarga, o usuário volta a autenticar a mesma sessão de teste e consulta o banco. Uma reserva persistida não gera envio automático. Após resposta ambígua de escrita, o cliente bloqueia outra decisão da mesma tentativa enquanto a interface permanecer aberta, consulta estado e comprovante. Claimed/recorded nunca exibem formulário. Não há armazenamento persistente no navegador, cookies ou retry automático. Sair desta interface limpa os dados locais e não revoga a sessão institucional. O prazo local e a expiração do mandato retiram o conteúdo exibido.

Limite: depois da recarga, o navegador não preserva o bloqueio volátil de uma resposta ambígua. O estado reserved é uma observação, não prova de que nenhuma chamada concorrente está em andamento; a decisão requer confirmação explícita e o banco impede dupla reivindicação. Uma interface reaberta não pode reconstituir a prova efêmera. Não se afirma entrega exatamente uma vez, nem revogação instantânea de dados já exibidos: atualização manual, nova consulta ou expiração retiram conteúdo. O serviço revalida autorização em todas as operações.

## Ensaios

Dois testes de núcleo do contrato/Fetch, novo subteste HTTP real sobre PostgreSQL descartável com serviço recriado e pools alternados, perda da resposta depois do commit e recuperação em chamada distinta, e ensaio Chromium em quatro larguras, recarga após reserva, cancelamento da confirmação, perda de resposta, recarga para recuperar comprovante, revogação e saída local. O ensaio visual usa adaptadores sintéticos com armazenamento em memória no servidor de teste; não constitui prova de persistência PostgreSQL após reinício do processo. O teste HTTP/PG é separado e usa dados descartáveis e provedores de identidade/grant de fixture. A nova CI deve ser aprovada.

Reprodução visual (Node 22, terminal interativo): node tests/integration/persistent-http-demo.cjs. Abrir endereço loopback exibido e informar o código temporário, sem compartilhá-lo. Encerra em cinco minutos. Sem credenciais institucionais.

## Próximos portões

Ensaiar o novo contrato Fetch em workerd, estabelecer transporte de banco adequado e auditável com autorização por comando, separar operações de leitura e gravação e verificar os controles de sessão institucional. Não habilitar gravações no Worker sem integração real, suspensão e testes. Mantêm-se pendentes provedores JWT/autorizações reais, logout institucional, competências não definidas, auditoria DEV em leitura, revisão independente e autorização específica de implantação. Não houve mudança de SQL, usuários, convites, DEV/PROD ou merge.

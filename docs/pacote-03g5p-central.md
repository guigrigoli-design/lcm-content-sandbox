# 03G.5P — Central administrativa local

A base é a PR nº 69 em `80a02f72ef6ffd28f2ed7072dbccaf1299eaf398`. A referência de resguardo é `backup/2026-12-13-03g5p-central`. A branch de desenvolvimento é `dev/03g5p-central`.

## Roteiro com cinco janelas

Na raiz do sandbox, use Node.js 24 em terminal interativo e execute `node tests/integration/central-demo-local.cjs`. Abra o mesmo endereço local em cinco janelas. Use um código diferente em cada uma. Os códigos expiram em cinco minutos. Mantenha-os fora de capturas e relatórios.

| Perfil | Verificação |
|---|---|
| Autor | Abra Minhas propostas, confira a notícia nos três idiomas e envie para revisão. |
| Revisor | Abra Propostas para revisão. Confira o texto e aprove. Na janela do autor, consulte o histórico. |
| Executor | Abra Execuções autorizadas, compare as alterações e simule. Confira o registro de dez etapas. |
| Reconciliador | Abra Reconciliações e confira a interrupção do evento. Registre a decisão. Atualize o histórico do executor para consultar o resultado. |
| Gestor | Abra Gestão de responsáveis e designe o perfil de teste 4 para Eventos. Confira a vigência em UTC. Revogue a designação e consulte o histórico. |

Use Atualizar para consultar mudanças de outras sessões. Encerrar uma sessão invalida apenas o código correspondente. Encerre o processo com Ctrl+C para remover os dados temporários. Reinicie para testar a devolução da notícia. Nesse caso, ela deve permanecer fora da fila do executor.

## Escopo e limites

O ensaio usa uma notícia previamente preenchida e um evento interrompido. O envio e a decisão editorial da central usam um adaptador sintético em memória. A demonstração exercita o registro de aprovação, a autorização de simulação previamente configurada e independente, a execução, a reconciliação e a gestão no diário SQLite local. A designação no painel não cria uma nova identidade nem entrega um código de sessão. Cada perfil de teste tem uma função fixa.

O editor completo e o fluxo de revisão com PostgreSQL descartável continuam no ensaio próprio. A central ainda não usa o banco institucional, não mantém histórico após o descarte do ensaio e não disponibiliza publicação. O histórico é uma consulta por perfil, sem acesso às operações administrativas dos demais. Não há atualização automática entre janelas.

## Conferência técnica

As seis suítes locais do fluxo passaram nos 77 casos com `node --require ./tests/no-network.cjs --test tests/*.test.cjs`. O teste HTTP recusou as vinte combinações de acesso a outros módulos, invalidou o código encerrado e preservou a outra sessão. O ensaio Chromium confere cinco contextos, navegação, ações e histórico. Consulte os checks da revisão final da PR.

Para descartar a alteração antes da integração, encerre o processo e retorne à base da PR nº 69. Nenhuma migração hospedada requer reversão.

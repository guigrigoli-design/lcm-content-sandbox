# 03G.6D — Instalação e suspensão da prévia editorial

## Parecer

Manter a integração hospedada suspensa. A base do site admite um único perfil de administrador, mesmo quando inativo. A simulação 03G.6C usava dois administradores em uma tabela simplificada. O novo ensaio demonstra a incompatibilidade com o índice real e mantém a restrição. A variante testada permite consultar uma decisão já registrada. Não habilita novas aprovações nem execução editorial.

A hipótese de trabalho usa o administrador como autor e um pesquisador ativo como segundo participante. A função admite também o perfil de coordenador, sujeito às mesmas restrições. Ser pesquisador ou coordenador não confere acesso por si só. A definição institucional de quem pode revisar, quem concede a permissão e por quanto tempo permanece aberta. A aprovação sintética foi inserida pelo responsável do ensaio e não representa ato de um revisor independente.

## Base e rastreabilidade

| Referência | Revisão |
|---|---|
| Central, [PR 82](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/82) | 8e82e75cd82735741413331de810d425ae3bbfa1 |
| Central, main consultada | fe1188dea41866db08af7be0b0d0e63a57c7a0de |
| [Site, cinco migrações originais](https://github.com/guigrigoli-design/lcm-eceme/tree/1d04d278528f770bf098d28b4e778600e14f3c6b/supabase/migrations) | 1d04d278528f770bf098d28b4e778600e14f3c6b |
| Resguardo da central | backup/2026-12-14-03g6d-preview-increment |
| Desenvolvimento | dev/03g6d-preview-increment |

A pasta tests/fixtures/access-03g6d contém cópias das cinco migrações do site na revisão acima. São insumos de teste congelados, fora de qualquer diretório de implantação. A comparação usa os cinco resumos SHA-256 do registro 03G.6B, com normalização de CR e espaços externos. Novos arquivos exigem revisão da referência. Esses cinco scripts só são executados uma vez na criação da base vazia do ensaio. Não os reaplicar em DEV. Não houve nova consulta ao histórico hospedado ou alteração de versões neste pacote.

## Ensaio reproduzível

A partir da raiz da central, a verificação estática não precisa de rede.

```sh
node --require ./tests/no-network.cjs --test tests/preview-increment.test.cjs
```

A integração usa o trabalho sandbox-real-driver já existente. O comando node --test tests/integration/local-pg.test.cjs executa, na ordem, a suíte original, o ensaio 03G.6C e o ensaio incremental. Cada base é distinta. Os papéis sintéticos do cluster criados no ensaio anterior são reutilizados. O novo ensaio exige o serviço PostgreSQL 17 descartável do fluxo de CI da central, em loopback. O esquema Auth, as sessões e as respostas de identidade são sintéticos. A ferramenta de teste carrega o esquema de perfis do site, suas políticas, gatilhos e funções reais. O serviço temporário é descartado ao fim do trabalho.

Os corpos SQL em tools/content-review/preview-increment dependem de uma transação explícita conduzida pelo instalador. O destino permitido é exclusivamente lcm_local_increment. O marcador de ensaio e a trava transacional comum a instalação e suspensão reduzem o risco de operação acidental. Eles não substituem o controle do destino pelo servidor. O candidato substitui o SQL simplificado da etapa 03G.6C em uma base nova. Não instalar ambos na mesma base.

## Permissões e dados

| Identidade | Acesso no ensaio | Limite |
|---|---|---|
| lcm_preview_login | Assume exclusivamente lcm_preview_reader | Sem herança ou leitura direta das tabelas institucionais |
| lcm_preview_reader | Uso do esquema da fila e execução de approved_preview | Uma função de consulta em transação de leitura |
| lcm_preview_owner | Proprietário sem login das estruturas privadas, acesso delimitado aos perfis e às colunas de sessão | Sem privilégios administrativos ou permissão de escrita nas tabelas de origem |
| Autor sintético | Perfil administrador, ativo, com AAL2 | Mesma sessão da submissão |
| Revisor sintético | Perfil pesquisador, ativo, com AAL2 | Mesma sessão da decisão, designação vigente e permissão específica |

As seis tabelas originais foram preservadas. A sétima, preview_permissions, vincula a submissão e a decisão ao autor, ao revisor, ao arquivo, à revisão e ao intervalo de validade. A concessão deve ser posterior ou simultânea à decisão. A consulta verifica a designação, a vigência, a ausência de revogação e a correspondência entre conteúdo, versão e evidência. O serviço devolve metadados ao revisor. A conta técnica consulta o conteúdo para validá-lo e precisa permanecer exclusiva do servidor.

A política adicional de perfil limita as linhas aos participantes ativos de permissões vigentes. O proprietário sem login é dono das tabelas da prévia e pode consultar os registros privados necessários à função. A leitura das dez colunas de Auth é pré-requisito simulado nas fixtures. O incremento não cria usuários, não altera Auth e não instala acessos de aplicação ou credenciais. Não transportar as permissões das fixtures ao ambiente hospedado sem revisão específica.

## Instalação, interrupção e reversão

1. O instalador verifica destino, concorrência, objetos de acesso, papéis e privilégios antes de criar os esquemas. Interrompe se já existirem ou se houver concessões incompatíveis.
2. Uma falha após a última concessão provoca rollback da transação inteira. Os testes conferem a ausência das novas estruturas e a preservação da base.
3. Depois de uma instalação confirmada, interromper novas requisições e drenar as conexões antes de suspender. A suspensão transacional revoga o uso do esquema e a execução da função, remove a política e as concessões de perfil introduzidas pelo incremento. A falha simulada durante essa operação também provoca rollback.
4. Uma suspensão confirmada mantém as tabelas, os registros de permissão, as versões e as decisões. Confirmar a recusa de uma nova leitura. Acesso prévio do proprietário às colunas de Auth e papéis do cluster têm ciclo de vida separado. Não reinstalar sobre os objetos preservados. Uma retomada exigirá procedimento específico revisado.
5. Para abandonar a proposta antes de integração, fechar a PR e voltar à base. Após integração, reverter o código por PR, mantendo as evidências.

## Condições para um próximo ensaio

Validar a política institucional do segundo participante antes de habilitar qualquer fluxo de aprovação. Conferir a procedência da decisão e testar sua emissão com identidades distintas. A prévia não comprova a geração legítima de uma decisão. Testar ciclos de troca de sessão e nova análise depois da expiração. Reavaliar a conexão TLS, o isolamento entre repositórios, o acesso efetivo a Auth e o destino antes de preparar qualquer instalação autorizada em DEV. O pacote não inclui rota pública, migração automática, convite, promoção de versão ou intervenção em PROD.

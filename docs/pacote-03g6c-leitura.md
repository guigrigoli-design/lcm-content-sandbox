# 03G.6C — Ensaio de leitura editorial isolada

A base da central é a [PR 81](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/81) em `45b9a6deedf916db0d73c4a8b68d98cba7753b83`. O resguardo é `backup/2026-12-14-03g6c-editorial-read` e a proposta está em `dev/03g6c-editorial-read`. A main da central consultada foi `fe1188dea41866db08af7be0b0d0e63a57c7a0de`. A [PR 29 do site](https://github.com/guigrigoli-design/lcm-eceme/pull/29) permanece separada. Este ensaio não altera o site nem ativa qualquer rota.

## Histórico

O arquivo `tools/content-review/access-history-03g6b.json` associa as versões do Git às cinco versões de DEV observadas no levantamento de 14/12/2026. Os resumos SHA-256 foram calculados sobre a [main do site](https://github.com/guigrigoli-design/lcm-eceme/tree/1d04d278528f770bf098d28b4e778600e14f3c6b/supabase/migrations) com remoção de CR e espaços nas extremidades. A equivalência com DEV vem da auditoria 03G.6B. A ferramenta offline compara arquivos com esse retrato. Ela recusa itens ausentes, duplicados, adicionais ou alterados. Para executar na raiz da central, SITE deve indicar uma cópia dessa revisão do site.

```sh
node tools/content-review/access-history.cjs "$SITE/supabase/migrations"
node --require ./tests/no-network.cjs --test tests/editorial-read.test.cjs
```

O resultado esperado é preservar as cinco entradas. Não houve nova consulta ao projeto hospedado ou reparo de versões. Antes de qualquer integração, refazer a conferência independente do histórico remoto e validar o plano de atualização numa cópia. Interromper se ele repetir SQL anterior. O comparador não simula o mecanismo de migrações do Supabase.

## Escopo do banco descartável

A consulta anterior dependia de funções que exigem o papel de escrita e bloqueiam linhas. Para a prévia, uma única função estável reúne as três verificações sobre um mesmo estado do banco. As funções anteriores e o adaptador local permanecem intactos.

| Esquema | Estruturas do candidato |
|---|---|
| lcm_content_reservation | Política de sessão e predicado valid_at |
| lcm_admin_drafts | Rascunhos e versões |
| lcm_review_queue | Designações, submissões, decisões, cálculo de evidência e approved_preview |

O SQL reutiliza seis definições de tabela e dois cálculos da referência, com teste de correspondência. Usa esquemas novos. Não é cumulativo com os scripts completos e não deve ser aplicado sobre eles. O proprietário sem login tem acesso de leitura às colunas de identidade necessárias na base fictícia. Como dono das seis tabelas, ele pode ler os registros com RLS habilitada. O papel leitor só recebe uso do esquema da fila e execução da função de prévia. Nenhum usuário final acessa esse papel.

Na CI, o trabalho sandbox-real-driver inicia PostgreSQL 17 descartável. O teste integrado cria uma segunda base vazia, lcm_local_preview, e separa a instalação das estruturas do carregamento de dados. A infraestrutura de teste com identidades, logins, permissões e cópias de dados fictícios fica restrita a tests/integration. O serviço inteiro é descartado no fim do trabalho.

## Limite da prévia

O servidor deve verificar a identidade do revisor, resolver as duas sessões atuais e obter a revisão da fonte vinculada à instalação. O cliente fornece apenas o identificador da submissão e a credencial de sessão. O adaptador repete as verificações de contexto ao fim. A função SQL exige sessão AAL2 ativa para cada participante, designação vigente, decisão de aprovação, versão mais recente, revisão e evidência coincidentes. O contrato JavaScript confere o conteúdo canônico e seu resumo. O retorno exclui conteúdo, identidades, sessões e permissão de execução.

A consulta representa o instante de leitura. Uma decisão posterior exige nova verificação. O resumo histórico da submissão não contém o repositório nem o caminho. A integridade da origem, do armazenamento e do vínculo entre rascunho e arquivo depende do servidor. O ensaio limita o escopo à central e aos dois catálogos de Notícias e Eventos.

## Antes de DEV

1. Confirmar a revisão independente, a origem, a referência de projeto permitida e o certificado antes de fornecer qualquer credencial. A conexão direta TLS proposta exige uma configuração exclusiva e independente da credencial. O ensaio usa um driver local e testes simulados das opções TLS. Não há conexão hospedada configurada.
2. Revisar com o responsável pelo banco as permissões efetivas, privilégios padrão, RLS e acesso restrito do proprietário a perfis e sessões. O leitor precisa de login exclusivo sem herança e apenas um papel. Verificar separadamente concessões diretas e rotinas já disponíveis no banco. Não transportar o esquema Auth ou a política de teste.
3. Preparar uma migração incremental específica, com política de sessão aprovada, sem dados de teste. Definir a carga sintética controlada e como o servidor validará os participantes. Confirmar que a instalação não será compartilhada entre os repositórios. Nenhuma habilitação automática de escrita ou convites.
4. Após autorização específica, testar o destino DEV e repetir casos válidos e recusas. Suspender a conexão se a referência, o beneficiário, os privilégios ou as evidências divergirem. PROD permanece fora do plano.

## Reversão

Antes da integração, encerrar a proposta e usar a revisão de base. Após integração, reverter por PR. O pacote não contém migração registrada para instalação automática. Uma futura alteração hospedada exigirá plano próprio, com suspensão do novo acesso, preservação de evidências e correção versionada.

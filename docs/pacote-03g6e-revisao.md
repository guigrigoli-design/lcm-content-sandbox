# 03G.6E — Decisão do revisor com administrador único

## Resultado e alcance

O candidato permite que a sessão do revisor consulte e decida uma proposta de Notícias ou Eventos em PostgreSQL descartável. As propostas partem de versões sintéticas já submetidas. Os testes novos criam as decisões pelo serviço de revisão. O cenário anterior da PR 83 continua usando sua decisão pré-carregada em outro registro para preservar os testes de regressão.

A hipótese de governança mantém um administrador autor, um pesquisador ou coordenador ativo como revisor e um serviço separado para a designação. No ensaio foi usado o perfil de pesquisador. O serviço de designação é representado por um login técnico exclusivo. A escolha institucional de quem o opera e a forma de auditar a identidade humana do responsável permanecem pendentes. A designação só pode confirmar o par que já consta da submissão e da atribuição ativa. Ela não altera o cadastro do site.

## Referências e reprodução

| Referência | Identificador |
|---|---|
| Base da central, [PR 83](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/83) | b687838215db1e02fab80729a6ab905e48a9c315 |
| Main da central consultada | fe1188dea41866db08af7be0b0d0e63a57c7a0de |
| Main do site consultada | 1d04d278528f770bf098d28b4e778600e14f3c6b |
| Resguardo do código | backup/2026-12-14-03g6e-review-mandate |
| Desenvolvimento | dev/03g6e-review-mandate |

A partir da raiz da central, executar o teste de serviço sem rede.

```sh
node --require ./tests/no-network.cjs --test tests/review-mandate.test.cjs
```

O trabalho sandbox-real-driver executa tests/integration/local-pg.test.cjs em PostgreSQL 17. Ele instala as cinco migrações originais numa base vazia com Auth sintético e executa o roteiro da PR 83. A etapa nova em tests/integration/mandate-pg.cjs usa a mesma base antes da suspensão final. O destino permitido é lcm_local_increment. As contas técnicas e as senhas fictícias existem apenas no serviço descartável da CI. As verificações de navegador cobrem a interface anterior. O serviço deste pacote é exercitado diretamente, sem rota HTTP.

## Fluxo de decisão

1. O emissor identifica a submissão, o autor, o revisor, a sessão do revisor e a revisão institucional. A função nominate verifica o vínculo e gera uma autorização exclusiva com prazo de 1 a 3.600 segundos. Esse limite é experimental e não estabelece política de retenção.
2. O serviço identifica o revisor pela sessão verificada. A solicitação do usuário não define a identidade nem o conteúdo. A função assess confere ambas as sessões AAL2, a designação, o prazo, a última versão ativa e a revisão de base. O serviço valida o conteúdo canônico e entrega o material para exame.
3. A decisão deve trazer a referência da consulta. Ela vincula a evidência da submissão ao repositório da central, ao arquivo, à autorização, aos participantes e às sessões. Uma nova autorização muda a referência. O servidor repete as verificações e registra uma única decisão terminal, com motivo padronizado.
4. Para uma aprovação, o emissor pode liberar separadamente a consulta do resultado com release_preview. Essa liberação termina até o vencimento da autorização original. Devolução e rejeição encerram a análise da versão. Uma nova versão exige outra submissão.
5. A função withdraw revoga o acesso à revisão e a eventual prévia no mesmo ato. Não remove a decisão registrada. Uma autorização expirada sem decisão deve ser encerrada explicitamente antes de emitir outra. O serviço não concede autorização de execução, reserva, publicação ou acesso ao GitHub.

| Decisão | Motivos permitidos |
|---|---|
| Aprovar | verified_content |
| Devolver | changes_required, missing_evidence |
| Rejeitar | invalid_content, policy_conflict |

## Garantias e limites

A conta de designação não registra decisões. A conta de revisão não concede permissões. A leitura posterior continua na conta própria da PR 83. As funções privadas usam o proprietário sem login e uma política de perfil adicional limitada a participantes ativos de autorizações vigentes. O SQL só aceita as contas técnicas previstas. O servidor é responsável por autenticar os usuários finais. A prova de identidade deste ensaio é simulada e não valida tokens do Supabase hospedado.

A submissão é bloqueada antes da decisão ou revogação. Os testes disputam duas decisões e retêm uma revogação aberta até observar a decisão bloqueada. Ao obter o bloqueio, a operação revalida a autorização. Esses testes cobrem o conflito por submissão. Mudanças externas de sessão ou da revisão do Git não participam da mesma transação PostgreSQL. A prévia continua sujeita à revalidação.

Se a resposta do COMMIT for perdida, REVIEW_COMMIT_UNCONFIRMED exige conferência do registro antes de outra ação. O serviço descarta a conexão e não repete a operação. A recuperação por consulta restrita ainda precisa ser validada. Uma falha de autorização não revela detalhes do banco ao solicitante.

## Suspensão e reversão

Os arquivos em tools/content-review/review-mandate são exclusivos de ensaio. A instalação depende do incremento anterior e de uma transação conduzida pelo instalador. Uma falha deve desfazer a transação. Antes da suspensão, interromper requisições e drenar as conexões. Executar o corpo de suspensão desta etapa e o da PR 83 na mesma transação. Eles retiram os acessos e as políticas adicionais, preservando autorizações, decisões, versões e auditoria. As contas de teste desaparecem com o serviço temporário.

Para abandonar a proposta, fechar a PR e voltar à base. Após eventual integração, reverter o código por PR. Não instalar estes scripts no Supabase hospedado. Uma versão para DEV dependerá da definição de autoridade, validação de autenticação e privilégios reais, revisão independente e aprovação específica.

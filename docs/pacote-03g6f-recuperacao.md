# 03G.6F — Recuperação de decisões após interrupção

## Escopo e decisão operacional

O revisor pode consultar o comprovante de uma tentativa sem reenviar a decisão. A consulta exige a autorização original vigente, a mesma sessão do revisor, o autor ainda habilitado, autenticação AAL2 das duas partes, a versão vigente e a mesma revisão de base. A aprovação não concede autorização para executar ou publicar. O histórico de designações fica separado da consulta do revisor.

Este pacote é exclusivo do ensaio local. A autoridade, os usuários e as sessões são sintéticos. O ensaio reinicia processos Node.js contra o mesmo PostgreSQL descartável. Não reinicia uma instalação hospedada nem verifica a durabilidade física diante de perda do servidor de banco de dados.

| Referência | Identificador |
|---|---|
| Base da central, [PR 84](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/84) | d0302a80abae351d41b81af5bb3256b8f7bfeda8 |
| Main da central consultada | fe1188dea41866db08af7be0b0d0e63a57c7a0de |
| Main do site consultada | 1d04d278528f770bf098d28b4e778600e14f3c6b |
| Resguardo da central | backup/2026-12-14-03g6f-review-recovery |
| Desenvolvimento | dev/03g6f-review-recovery |

## Como interpretar uma falha

| Resposta | Significado | Comportamento da interface |
|---|---|---|
| confirmed | O registro corresponde à tentativa, à proposta, à designação e à evidência. | Mostrar o comprovante e manter o envio bloqueado. |
| not_visible | A consulta não encontrou decisão visível naquele instante. Pode haver uma transação em curso. | Permitir nova consulta sem reenviar a decisão. |
| unmatched | Há uma decisão, mas a tentativa não corresponde ou a evidência não confere. | Não revelar a decisão de outra tentativa. Encaminhar a divergência para conferência autorizada. |
| RECOVERY_UNAVAILABLE | Falhou a validação de acesso, do estado atual ou da comunicação. | Manter o envio bloqueado. Verificar a autorização antes de nova consulta. |

O estado REVIEW_COMMIT_UNCONFIRMED indica perda de confirmação. Em nenhuma hipótese a ausência de comprovante autoriza a repetição automática. Se o revisor perdeu a sessão, a designação expirou ou a revisão institucional avançou, a conferência precisa seguir uma via independente e autorizada. O pacote não oferece acesso excepcional.

## Persistência e permissões

1. A interface gera um UUID v4 por tentativa. Antes do envio, o adaptador exige confirmação explícita de que as referências mínimas foram preservadas. O servidor valida o formato e obtém o usuário e a sessão de uma fonte confiável.
2. O serviço createTrackedReviewService usa a função assess_recorded. A função anterior continua interna e sua execução direta pelo login de avaliação é revogada. A decisão e o comprovante são gravados na mesma transação. Uma tentativa repetida em outra submissão desfaz a segunda gravação.
3. O comprovante vincula a tentativa à autorização, ao identificador da decisão e à evidência examinada. Decisões anteriores sem identificador de tentativa não recebem comprovantes retroativos. O retorno confirmado inclui os identificadores da tentativa, da submissão e da decisão, motivo, resultado e data. Não inclui dados do autor, sessão, texto do catálogo ou autorização de execução.
4. A conta exclusiva lcm_receipt_login executa apenas a consulta prevista em transação de leitura. O servidor revalida o contexto antes e depois da consulta. A conta de revisão não lê a tabela de comprovantes e a conta de consulta não registra decisões.
5. O emissor técnico pode consultar as últimas 50 designações de cada submissão por mandate_history, em transação de leitura. O indicador truncated informa se há registros anteriores. Os estados são vigente, revogada ou expirada. O histórico deriva das designações preservadas e não identifica o operador humano atrás do login técnico.

## Preparação da interface

O módulo tools/content-review/review-recovery/panel.mjs oferece createDecisionFlow com os métodos submit, consult e snapshot. A tela futura precisa fornecer os adaptadores save, write e read. A função save deve preservar apenas id, mandate e attempt e retornar true antes da transmissão. O adaptador não armazena token, decisão, motivo, conteúdo ou vínculo criptográfico. A restauração usa previous e começa com a escrita bloqueada. Se a preservação falhar, checkpoint_failed impede o envio.

Os testes usam uma referência serializada em memória e duas instâncias do controlador. Não há armazenamento persistente escolhido para o navegador. Antes de integrar a tela, definir isolamento por usuário, instalação e sessão, descarte seguro, coordenação entre abas e mensagens acessíveis. Consultar o servidor continua obrigatório. A referência local nunca concede acesso.

## Reprodução e suspensão

Na raiz da central, executar as suítes sem rede.

```sh
node --require ./tests/no-network.cjs --test tests/review-mandate.test.cjs tests/review-recovery.test.cjs
```

O trabalho sandbox-real-driver usa PostgreSQL 17 e o banco lcm_local_increment. Depois dos testes anteriores, instala a recuperação na mesma base. Os testes simulam a perda de comunicação após COMMIT e após ROLLBACK. Um segundo processo solicita o comprovante. Há verificações de visibilidade durante uma gravação, concorrência, revogação, retorno da tela e suspensão. O teste de navegador existente cobre a interface anterior. A futura tela não foi publicada.

Drenar as conexões antes de suspender. Executar os corpos de suspensão de 03G.6F, 03G.6E e 03G.6D, nessa ordem e na mesma transação do ensaio. Eles preservam comprovantes, decisões, autorizações, versões e auditoria. Não reabilitar a função antiga para contornar o registro. A restauração do serviço exige revisão própria. Para abandonar a proposta antes de integrar, fechar a PR e usar a revisão de base. Depois de uma integração, reverter por PR preservando os dados.

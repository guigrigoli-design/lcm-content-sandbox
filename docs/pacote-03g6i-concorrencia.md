# 03G.6I — Revalidação concorrente da fila de revisão local

Base: PR 87, commit 261fd9c6a8bfbdbc697cfc8f24438d0d78df2d64. Escopo restrito ao adaptador local de revisão editorial. Nenhuma alteração em migrações, contas, distribuição, ambientes hospedados ou autorização de execução.

## Problema e solução

Uma designação pode ser revogada, expirar ou desaparecer entre a primeira listagem e a abertura da referência de tentativa. Antes, a exceção interrompia toda a montagem do painel. Agora, somente uma nova listagem autorizada que comprove a ausência de uma designação ativa permite descartar a linha afetada. Uma falha na nova listagem, uma mudança de sessão, perfil ou nível de autenticação, ou a permanência da designação ativa não permite ignorar a exceção. A listagem final continua obrigatória. O descarte visual não altera reservas nem comprovantes.

## Reprodução

Em Node.js 22 atualizado, a partir da raiz do sandbox:

```sh
node --require ./tests/no-network.cjs --test tests/central-review.test.cjs
```

Os dois novos testes utilizam exclusivamente a fila sintética: revogação, expiração e retirada durante a classificação; falha transitória com designação ativa, mudança de sessão, rebaixamento do nível de autenticação e mudança de perfil. Espera-se que a linha retirada não apareça no painel ou histórico, que a decisão original permaneça e que falhas de autorização impeçam a resposta. Conferir também os quatro trabalhos de CI.

## Limites

Não se trata de fila institucional compartilhada nem de autorização entre sessões. Não há alteração de identidade, chaves, retenção, concorrência distribuída ou reconciliação de reservas interrompidas. A revisão independente permanece necessária. Não mesclar ou implantar sem autorização.

## Reversão

Antes da integração, fechar a PR e retomar a base da PR 87. Depois de eventual integração autorizada, reverter por PR, preservando decisões e comprovantes.

# 03G.6J — Projeção local de fila compartilhada

Base: PR 88, commit 599ae87fcb5ba20b369a0ee3fd97b9f25d93eb83. Esta etapa adiciona um adaptador local e testes sintéticos, sem substituir o despachante, a autorização transacional, as funções SQL ou a interface hospedada.

## Contrato

O servidor verifica o token por meio de um resolvedor confiável, obtém o HEAD vigente, carrega uma fotografia consistente da fila por meio de um adaptador confiável e verifica novamente identidade, sessão, perfil, AAL2 e HEAD. A fotografia contém propostas, autoria, sessão original, revisor designado, versão, base, título, estado terminal e mandato opcional. O adaptador valida estrutura e unicidade e não aceita identidade ou fila fornecida pelo navegador. Limites locais: 500 registros na fotografia e 100 na projeção; exceder o limite bloqueia a resposta, sem truncamento silencioso.

- Autor: somente propostas próprias da sessão original; projeção de identificador, tipo, versão, título e estado geral. Não recebe mandato, identidade do revisor, tentativa ou comprovante. A restrição à sessão original é conservadora para este ensaio, não uma alteração da política institucional.
- Revisor: somente propostas de outro autor, com mandato próprio vinculado à sessão, vigente, não revogado e base coincidente com o HEAD. A decisão terminal não volta à fila de trabalho. Apenas uma referência local no mesmo escopo permite consultar o comprovante pelo fluxo existente.
- A decisão e a recuperação continuam sob os serviços autorizadores existentes. A fotografia da fila não é uma autorização para gravar. A revalidação da interface não substitui os locks e verificações da transação PostgreSQL.
- Outra sessão do mesmo usuário não herda a designação nem o comprovante. Nova designação e reconciliação de uma tentativa sem comprovante exigem procedimentos separados.

## Testes

```sh
node --require ./tests/no-network.cjs --test tests/shared-review-queue.test.cjs
```

Sete testes exercitam autoria e revisão segregadas, mudança de identidade e base durante leitura, dados inválidos, revogação, expiração, duas instâncias da central disputando uma reserva, decisão terminal única no serviço sintético, perda de resposta, recuperação pela sessão original e bloqueio após retirada do mandato. Os testes usam memória compartilhada e dados fictícios; não provam concorrência distribuída. A CI existente continua testando os candidatos PostgreSQL e os fluxos anteriores separadamente.

## Limites e reversão

Não há carregador institucional implementado, nova rota HTTP, persistência distribuída, migração SQL, mudança de perfis, rotação de chaves ou recuperação entre sessões. A fotografia pode ficar obsoleta; os serviços transacionais devem negar uma gravação incompatível. O contrato do carregador real e a consistência da fotografia deverão ser homologados separadamente, em PostgreSQL descartável. A revisão independente permanece necessária.

Não mesclar ou implantar sem autorização. Para abandonar o candidato antes de integração, encerrar a PR e retomar a base da PR 88. Nenhum dado institucional foi modificado.

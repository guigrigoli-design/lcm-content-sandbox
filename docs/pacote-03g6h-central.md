# 03G.6H — Revisão editorial na central administrativa local

A [PR 87](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/87) amplia a central de teste sobre a [PR 86](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/86). A interface administrativa usa português e exibe o conteúdo de Notícias e Eventos em português, inglês e espanhol.

| Referência | Valor |
|---|---|
| Base da PR 86 | 4810f9baec9a1498d1dfb6ff855cfe93701f61b3 |
| Main da central consultada | fe1188dea41866db08af7be0b0d0e63a57c7a0de |
| Main do site consultada | 1d04d278528f770bf098d28b4e778600e14f3c6b |
| Resguardo | backup/2026-12-14-03g6h-central-review |
| Desenvolvimento | dev/03g6h-central-review |
| Aprovação e implantação | Em revisão, sem merge ou publicação |

## Como conferir

Em Node.js 22 atualizado com suporte a node:sqlite, em ambiente POSIX, executar a partir da raiz do sandbox.

```sh
node tests/integration/central-demo-local.cjs --review-desk
node tests/integration/export-central-review.cjs > LCM-03G6H-Demonstracao.html
```

O primeiro comando abre um servidor local de cinco minutos. Cada código temporário corresponde a uma competência atribuída no servidor. A opção de revisão usa uma fila fictícia própria para o revisor. Os demais perfis conservam o cenário anterior. Para ensaiar o fluxo compartilhado original, iniciar sem a opção. A demonstração HTML começa diretamente com um revisor fictício, sem autenticação, rede ou gravação em disco. Recarregar a página reinicia o exercício.

1. Conferir três propostas para revisar, nenhuma confirmação pendente e nenhuma decisão confirmada. Duas designações encerradas ficam fora das contagens.
2. Abrir a revisão editorial, selecionar uma proposta e conferir o conteúdo nos três idiomas. Escolher uma decisão e o motivo padronizado.
3. Na demonstração HTML, marcar a falha simulada antes de confirmar. Voltar ao painel geral. O resultado esperado é de duas propostas para revisar, uma confirmação pendente e zero decisões confirmadas.
4. Desmarcar a falha e consultar o histórico. A mesma tentativa deverá aparecer com seu comprovante. O painel passa a indicar duas propostas para revisar, zero confirmações pendentes e uma decisão confirmada.

## Escopo da recuperação

O servidor revalida perfil, usuário, sessão, nível de autenticação e designação. O histórico fica restrito a propostas visíveis na mesma sessão com designação vigente. A consulta ao serviço valida o comprovante antes da contagem. Uma referência sem confirmação permanece pendente. Os totais são calculados ao entrar no painel geral e ao atualizá-lo. As filas abertas verificam mudanças a cada cinco segundos, conforme a conexão e o agendamento do navegador.

O adaptador local usa um diretório privado e um arquivo SQLite com acesso restrito ao proprietário. A chave de pesquisa é o resumo SHA-256 do escopo de usuário, sessão, proposta e designação. A tentativa e o estado de envio são cifrados com AES-256-GCM, com o resumo autenticado junto ao registro. A chave de 32 bytes é fornecida separadamente pelo processo. A autorização de envio é mantida em memória. Uma reserva única e uma atualização condicional controlam a concorrência local. A interrupção entre reserva e envio exige conferência. Não existe reenvio automático.

O teste de reinicialização preserva o arquivo, a chave e a sessão de origem, troca o código de acesso local e reabre o mesmo comprovante. O servidor interativo descarta o diretório e a chave ao encerrar normalmente. O HTML usa apenas memória. Nenhum deles fornece um arquivo institucional permanente de decisões.

## Evidência e limites

```sh
node --require ./tests/no-network.cjs --test tests/received-review.test.cjs tests/central-review.test.cjs
node tests/integration/central-restart.cjs
```

Os dois comandos passaram localmente, com 11 testes e um ensaio HTTP de reinicialização. A primeira execução da integração detectou um botão oculto adicional para perfis antigos. O menu passou a criar esse botão somente para o perfil de revisão integrado. O teste original dos quatro botões foi preservado. Na [execução após a correção](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49391578137), os quatro trabalhos passaram, com 545 testes do núcleo, 74 de integração e ensaios no navegador. As verificações do último commit constam na PR.

O trabalho sandbox-real-driver verifica separadamente a recuperação em PostgreSQL 17 descartável e a navegação em Chromium com dados sintéticos. O teste da central inclui teclado, toque e larguras de 360, 390, 430, 768, 1280 e 1440 pixels, além de 844 × 390 em paisagem. Faltam testes físicos, leitores de tela, Firefox e WebKit.

Antes de qualquer integração hospedada, validar a fila compartilhada com identidade institucional, a indicação de revisores, a recuperação entre sessões, a retenção e rotação de chaves, a concorrência distribuída e a reconciliação de interrupções. O histórico local não cobre decisões sem referência nesta sessão. Nenhuma conta, migração hospedada ou configuração de DEV e PROD foi modificada.

Para interromper, encerrar o servidor e voltar à base da PR 86. Após eventual integração, reverter por PR preservando decisões e comprovantes.

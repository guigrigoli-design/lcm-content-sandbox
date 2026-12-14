# 03G.6G — Painel de revisão editorial

## Alcance da proposta

O novo painel funciona em uma sessão exclusiva do revisor, no ambiente local da central. A fila recebe propostas previamente atribuídas de Notícias e Eventos. Cada item abre a versão correspondente, com os registros enviados em português, inglês e espanhol. A interface administrativa está em português. Os campos de texto, nomes de arquivo e links são exibidos como texto. A página não carrega imagens ou documentos dos registros.

| Referência | Revisão |
|---|---|
| Base da central, [PR 85](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/85) | 25689b552c68030fada6b0ba4c949574a1f9c42b |
| Main da central consultada | fe1188dea41866db08af7be0b0d0e63a57c7a0de |
| Main do site consultada | 1d04d278528f770bf098d28b4e778600e14f3c6b |
| Resguardo | backup/2026-12-14-03g6g-review-ui |
| Desenvolvimento | dev/03g6g-review-ui |

## Demonstração offline

O arquivo HTML independente usa referências e conteúdos fictícios. O revisor pode escolher uma proposta, conferir os idiomas, selecionar a decisão e o motivo e confirmar. A opção para simular perda da resposta permite experimentar a consulta posterior do comprovante. Recarregar a página reinicia a demonstração. Não há autenticação, comunicação externa ou armazenamento persistente nesta variante.

A partir da raiz da central, gerar o arquivo ou executar a demonstração com um código temporário de sessão em terminal local.

```sh
node tests/integration/export-review.cjs > LCM-03G6G-Demonstracao.html
node tests/integration/reviewer-local.cjs
```

O segundo comando inicia o servidor somente em loopback por até cinco minutos. O terminal exibe o endereço e o código temporário. O código é mantido em memória na página e precisa ser reinserido após recarregamento. O encerramento invalida a sessão e remove os dados visíveis. A demonstração e o servidor interativo usam o mesmo controlador da PR 85, com transporte e decisões sintéticos.

## Decisões e recuperação

1. O servidor recebe a lista da sessão autorizada. A identidade e o nível de autenticação são revalidados pelo adaptador. Uma proposta fora da fila, expirada ou revogada não é aberta. Os dados da sessão e o vínculo interno da autorização não são retornados pela listagem.
2. Os campos da proposta são somente de leitura. Nenhuma decisão vem marcada. O motivo precisa pertencer à decisão escolhida. O diálogo inicia com foco em Voltar e permite cancelamento pelo teclado.
3. Primeiro o controlador reserva a referência da tentativa no servidor. O servidor valida o vínculo e consome a reserva antes de aguardar a gravação. A partir daí, inclusive diante de perda da resposta, o painel apenas consulta o comprovante. Duas solicitações concorrentes para a mesma tentativa não geram duas decisões.
4. A tela diferencia resultado confirmado, gravação ainda não visível, tentativa divergente e consulta indisponível. O comprovante apresenta o resultado, a versão, o motivo e os identificadores da decisão e da tentativa. Não há comando de execução ou publicação.
5. A expiração local e a atualização periódica da fila a cada cinco segundos retiram informações de propostas encerradas. Essa atualização depende da conexão e do agendamento pelo navegador. O servidor deve sempre decidir sobre o acesso na hora da requisição.

## Evidência reproduzível

```sh
node --require ./tests/no-network.cjs --test tests/received-review.test.cjs
```

O trabalho sandbox-real-driver separa os dois ensaios. O teste em tests/integration/recovery-pg.cjs liga o despachante da fila aos serviços de decisão e recuperação em PostgreSQL 17 descartável. Ele usa uma proposta sintética e consulta sua autorização no banco de teste. O teste tests/browser/received-flow.cjs usa o servidor de demonstração com dados fictícios e o HTML exportado em Chromium. Ele percorre larguras de 360, 390, 430, 768, 1280 e 1440 pixels, além de 844 × 390 em paisagem. Verifica toque, teclado, foco, cancelamento, largura do documento, decisões, revogação e recuperação. O ensaio não certifica conformidade integral de acessibilidade.

## Limites e reversão

A conexão do navegador aos serviços hospedados permanece desativada. O servidor interativo usa um mapa em memória separado por usuário, sessão, proposta e autorização. Isso permite reabrir a consulta durante a mesma sessão do servidor, mas não restaura a referência após reinicialização desse processo. A recuperação de um comprovante persistido no PostgreSQL continua exigindo os identificadores da tentativa e autorização válida. Antes de DEV, definir a fonte institucional da fila, o armazenamento protegido das referências, a integração de sessão e os testes de navegador com autenticação real. Também faltam verificações físicas, leitores de tela e outros motores de navegador.

Para interromper o ensaio, encerrar o servidor local. Antes de integrar, fechar a proposta e retomar a base. Após integração, reverter o código por PR e preservar decisões e comprovantes. O pacote não altera as migrações, os dados ou a distribuição do site.

# 03G.6N — Interface local de supervisão administrativa

Base: PR 92, commit 615e5409034f54f5498bb98ef77e7c781f95ba4d. Candidato isolado, sem implantação institucional.

## Demonstração manual

Em uma cópia local da branch dev/03g6n-supervision-ui, com Node 22, executar em terminal interativo:

```sh
node tests/integration/supervision-demo-local.cjs
```

Abrir o endereço loopback exibido, inserir o código temporário do emissor e consultar os 12 registros fictícios. A sessão dura no máximo cinco minutos. Não compartilhar o código. Encerrar com Ctrl+C. A demonstração não utiliza PostgreSQL, GitHub remoto, Supabase ou dados reais.

## Implementação

Tela local separada da central existente, com identidade visual compatível, cartões de contagem por página, filtro local, cursor de dez propostas por página, atualização desde o início, histórico e encerramento. Layout adaptável, controles de teclado, foco no histórico, retorno ao botão de origem, status anunciado e limpeza dos dados ao sair ou perder acesso. Renovação e revogação aparecem desabilitadas, com justificativa; nenhuma confirmação executável ou comando de escrita é exposto.

O console fixa usuário e sessão de emissor AAL2 fornecidos por resolvedor confiável e revalida antes/depois de consultas. Aceita somente list/history/logout, limita o histórico a uma proposta da página corrente e não aceita cursor arbitrário. O servidor local usa o mecanismo existente de loopback, segredo temporário e CSP. O adaptador de histórico reutiliza mandate_history por meio de login técnico e transação read-only, validando o formato do retorno. Nenhum novo SQL ou privilégio é criado.

## Homologação

O ensaio Chromium reutiliza a demonstração fictícia: sete tamanhos de viewport, teclado, filtros, paginação, histórico, perda de AAL2, logout, ausência de armazenamento e de chamadas de escrita. A integração PostgreSQL exercita o console com createSupervisionReader e createMandateHistoryReader no banco descartável, inclusive bloqueio de histórico não listado e perfil técnico incorreto. Os dois testes são separados: a UI não foi ligada a uma instância institucional ou a um navegador sobre PostgreSQL real.

## Limites

Não é uma rota hospedada nem uma integração definitiva com a navegação da central existente. O emissor humano e seu resolvedor institucional, a trilha de responsabilidade, a confirmação de operações sensíveis e a reconciliação distribuída ainda precisam de definição. A página é uma fotografia; não há atualização automática de vigência. O histórico é restrito ao emissor técnico conforme o contrato anterior, com até 50 registros. Não há teste com leitor de tela ou dispositivo físico. Não mesclar nem implantar sem autorização. Não há alteração de DEV/PROD, convites, usuários ou migrações institucionais.

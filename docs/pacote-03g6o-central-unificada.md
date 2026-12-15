# 03G.6O — Central administrativa unificada

Base: PR 93, commit 559a874a74c0924ec84295c7f51531447b5f0b1a. Sandbox local, sem alteração de código hospedado, contas, migrações institucionais ou políticas de acesso.

## Competências

A demonstração comum reúne Autor, Revisor, Executor, Reconciliador, Gestor e Emissor. Cada credencial local seleciona um único manipulador no servidor; não há seleção de competência pelo navegador. Gestor e Emissor permanecem distintos: o primeiro conserva as rotinas simuladas anteriores; o segundo consulta apenas a supervisão editorial. A central não concede cumulatividade de papéis nem modifica o índice de administrador único.

O adaptador createIssuerCentral permite somente listagem do painel geral ou inventário, cursor de página do inventário ativo, histórico de uma proposta visível e logout. A autorização AAL2 e a fixação de usuário/sessão continuam a cargo de createSupervisionConsole. Comandos de outros módulos são rejeitados. Renovação e revogação editoriais permanecem desabilitadas. O fluxo de supervisão não acrescenta SQL, permissões ou rotas remotas.

## Demonstração

Em uma cópia local desta branch, com Node 22, terminal interativo:

```sh
node tests/integration/central-demo-local.cjs --unified
```

Abrir o endereço loopback fornecido e usar um código temporário de perfil por sessão. Não compartilhar os códigos. A sessão dura no máximo cinco minutos; Ctrl+C encerra o processo. A demonstração contém somente dados fictícios e não é uma integração com a identidade institucional.

## Interface e testes

A tela comum apresenta ao emissor painel inicial, inventário de dez itens por página, filtro local, histórico, atualização e encerramento. O histórico administrativo genérico e o formulário de gestão ficam ocultos no perfil emissor. A perda de autorização limpa a tela e exige novo acesso. Ao trocar de perfil por logout e outra credencial, os elementos de supervisão são removidos.

Três testes de núcleo exercitam os limites do adaptador, comandos e revalidação de sessão. O ensaio Chromium usa as seis credenciais na mesma origem e verifica acesso cruzado negado, navegação do emissor, paginação, filtros, foco, quatro larguras, perda de AAL2, logout e troca de perfil. A integração PostgreSQL descartável também exercita a mesma camada sobre os leitores já homologados. Os fluxos visuais anteriores continuam na CI.

## Limites e reversão

O servidor e os dados permanecem locais. A navegação compartilhada não representa uma única identidade institucional, nem concede ao gestor poderes de emissor. Não há vínculo definitivo com identidade institucional, integração dos seis fluxos à mesma base de dados real, supervisão hospedada ou habilitação de operações sensíveis. A expiração de uma designação continua dependente de atualização da fotografia. Testes de leitor de tela e dispositivos físicos ainda não realizados. A CI deve aprovar todos os grupos; não mesclar ou publicar sem autorização.

Para abandonar o candidato antes de integração, encerrar a PR e retomar a base anterior; a demonstração isolada do Pacote 03G.6N permanece disponível.

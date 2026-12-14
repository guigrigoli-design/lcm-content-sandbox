# 03G.6A — Compatibilidade da simulação editorial

## Delimitação da revisão

Candidato de código para homologação isolada. O conjunto abrange Notícias e Eventos. A migração de alunos continua no fluxo próprio, com duas conferências de catálogo. O site público, a configuração de implantação, o esquema PostgreSQL hospedado e as contas institucionais ficam fora deste pacote.

| Linha | Base de desenvolvimento | Revisão do código de simulação | Verificações |
|---|---|---|---|
| Site | [PR nº 28](https://github.com/guigrigoli-design/lcm-eceme/pull/28) em `f30b763c30b763875b4aec4c3f1144e9efc113e9` | [a93d161e9797](https://github.com/guigrigoli-design/lcm-eceme/commit/a93d161e97973a088cb89ad524022d86b5b71882) | [GitHub Actions](https://github.com/guigrigoli-design/lcm-eceme/actions/runs/49219380091) |
| Central | [PR nº 80](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/80) em `28c6ef47f63dcfe9bcede9a6cd0455418bf9f4a7` | [0f5bf4e3db90](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/0f5bf4e3db901d5df88fdb2c00e43620f6d2ef21) | [GitHub Actions](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49219373445) |

As referências main consultadas foram `1d04d278528f770bf098d28b4e778600e14f3c6b` no site e `fe1188dea41866db08af7be0b0d0e63a57c7a0de` no sandbox. Em cada repositório, o resguardo é `backup/2026-12-14-03g6a-approval-contract` e o desenvolvimento está em `dev/03g6a-approval-contract`. Os números das PRs são próprios de cada repositório.

## O que deve coincidir

Seis módulos em `tools/content-review` têm o mesmo conteúdo nas duas linhas. O teste cruzado compara os arquivos e exercita as duas implementações sobre os mesmos dados fictícios.

| Módulo | Responsabilidade |
|---|---|
| approval-contract.cjs | Verificar o conteúdo, a evidência da submissão e o vínculo da aprovação |
| editorial-simulation-local.cjs | Conferir titularidade, revisor, decisão, última versão ativa e revisão da base por meio de consultas injetadas |
| simulation-governance.cjs | Conferir designações vigentes, segregação de funções e confirmação da decisão |
| local-simulation-journal.cjs | Reservar a operação, registrar etapas e identificar o repositório do diário |
| simulation-reconciliation.cjs | Conferir a visão do responsável e registrar a decisão sobre falha ou interrupção |
| simulation-retention.cjs | Classificar registros em modo de leitura, sem descarte |

A autorização de execução continua separada da aprovação. O adaptador de ensaio obtém a decisão do servidor, verifica o motivo padronizado, recalcula o resumo do conteúdo e confere a evidência PostgreSQL no formato existente. A confirmação é lida novamente após a autorização de governança. O vínculo local de versão 2 inclui o repositório, a submissão, o caminho, a base, o autor, o revisor, a decisão e os dados da versão revisada. O executor recebe uma autorização específica da instalação, vinculada à sessão. O simulador confere repetidamente o contexto e a revisão da base. Os identificadores de efeitos são sintéticos.

## O que permanece separado

- `simulation-scope.cjs` fixa o repositório em cada instalação. A central também admite revisão de outros catálogos, com simulação editorial restrita aos dois tipos indicados. A origem da conexão de leitura deve ser verificada pelo servidor. A evidência PostgreSQL anterior, sozinha, não identifica a instalação.
- `simulate-approved.cjs` mantém as duas interfaces antigas de ensaio no site. Elas recusam propostas com metadados da revisão governada. A central expõe somente o simulador governado. Os módulos de escrita conservam os destinos próprios e não recebem transporte remoto nos ensaios.
- Cada instalação deve usar seu próprio diretório privado. Na primeira abertura pelo novo código, o diário governado recebe uma identificação local em `simulation_scope_v1`. Um diário já identificado para outro destino é recusado. Para um arquivo anterior sem identificação, a origem deve ser conhecida antes da abertura. O marcador não comprova retroativamente sua procedência.
- Confirmações antigas permanecem gravadas. Uma proposta ainda não executada precisa de nova confirmação específica. Uma reserva anterior continua bloqueando repetição, inclusive após nova confirmação. Um histórico sem evidência suficiente permanece preservado para análise.

## Evidências e reprodução

A cópia local passou em 119 testes do site e 212 da central. Esses números têm sobreposição com as suítes de CI. O ensaio PostgreSQL descartável da central exercitou a devolução, a correção, a execução autorizada e a recuperação do histórico após nove reinícios. No site, a leitura PostgreSQL foi testada com respostas sintéticas injetadas. A suíte de qualidade do site também testa as páginas públicas. Essa cobertura não equivale à validação da central em um endereço hospedado.

Com Node.js 24, a partir da raiz do site e usando cópias locais confiáveis, executar os comandos abaixo. A variável SANDBOX aponta para a revisão correspondente da central. SITE_ANTERIOR e SANDBOX_ANTERIOR apontam para as duas bases da tabela.

```sh
node --test tests/content-review-*.test.cjs
node --require "$SANDBOX/tests/no-network.cjs" tests/integration/compare-simulators.cjs "$SANDBOX"
node --require "$SANDBOX/tests/no-network.cjs" tests/integration/previous-journals.cjs "$SANDBOX" "$SITE_ANTERIOR" "$SANDBOX_ANTERIOR"
```

Os dois roteiros de comparação estão no repositório do site, na revisão final desta etapa. O primeiro passou nos três casos de paridade dos módulos, Notícias e Eventos. O segundo passou nos quatro casos de atualização dos diários de sucesso e falha das duas bases. Foram comparadas as tabelas de designações, reservas, eventos, vínculos e confirmações. Os ensaios só criam bancos descartáveis em diretórios temporários.

## Antes de um ensaio hospedado

1. Fixar as duas revisões candidatas e verificar novamente as diferenças em relação às respectivas bases. Manter a correção da PR nº 64 da central.
2. Conferir, somente em leitura, a revisão institucional de conteúdo, o destino DEV, a origem das sessões e a disponibilidade das funções de consulta. O código deste pacote não provisiona essas funções no site.
3. Testar os limites entre os perfis com identidades sintéticas e uma conexão exclusiva de DEV. Recusar base desatualizada, revisor sem designação, autorização de outra instalação e repetição de operação.
4. Registrar o resultado da revisão independente e decidir separadamente sobre integração e implantação. A política de retenção e a designação institucional definitiva continuam pendentes.

## Reversão

Antes de integrar, encerrar as PRs e retomar as respectivas bases. Após integração, reverter por PR em cada repositório. Preservar os diários e seus marcadores. Uma versão anterior não reconhece os novos limites, portanto não reutilizar o banco atualizado para novos ensaios com o código antigo. Manter as evidências originais. Nenhum procedimento de reversão hospedada foi executado.

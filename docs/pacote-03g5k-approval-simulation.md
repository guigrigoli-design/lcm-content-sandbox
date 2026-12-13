# 03G.5K • Da aprovação editorial à execução simulada

Base da PR 64 do sandbox em ec39b13227046729ed0b34fa44e40f12a3110bc7. Resguardo backup/2026-12-12-03g5k-approval-simulation. Desenvolvimento dev/03g5k-approval-simulation. Origem das rotinas locais de simulação, persistência, reconciliação, governança e retenção na PR 28 do site em f30b763c30b763875b4aec4c3f1144e9efc113e9. O sandbox usa seu próprio writer.cjs, com efeitos Git sintéticos. Não há importação de dados institucionais, segredo ou transporte de escrita do site.

## Alcance

A interface do 03G.5C continua responsável por submissão, inspeção e decisão. O teste do Chromium entrega o identificador da proposta selecionada ao ensaio Node local enquanto a sessão sintética de revisão está aberta. Não existe botão de execução, endpoint de simulação, permissão real ou migração de banco nesta alteração. O ensaio mantém o arquivo SQLite em diretório temporário e o remove ao terminar.

O adaptador editorial-simulation-local.cjs usa as funções existentes inspect, decision_status e history no PostgreSQL descartável por meio de uma consulta parametrizada. O ambiente de teste fornece as identidades sintéticas originais. A consulta confirma o vínculo de autoria e o acesso atual do revisor. O executor recebe permissão distinta no simulador, sem receber acesso à inspeção da proposta. O teste usa atores sintéticos adicionais para designar competências, simular e reconciliar. A concessão é programática no teste e não representa aprovação humana de execução real.

## Contratos verificados

| Evidência | Composição |
|---|---|
| contentDigest | SHA-256 do texto JSON canônico do conteúdo |
| evidenceHash | SHA-256 da sequência lcm-review-decision-v1, submissão, tipo, rascunho, versão, revisão do ciclo, SHA base, contentDigest e revisor, com delimitador vertical |
| digest | SHA-256 da serialização JSON de path, baseSha e content, nessa ordem |

A aprovação exige decisão approve com motivo verified_content, revisor designado distinto do autor, versão mais recente, registro ativo e revisão vigente. O plano mantém os três valores separados. A confirmação governada inclui o vínculo de revisão. Alterar a revisão do ciclo invalida a confirmação anterior mesmo quando o conteúdo permanece idêntico. Os hashes não são assinaturas digitais. A referência HEAD é sintética.

Somente data_news.json e data_events.json são elegíveis. A admissão de IC é uma operação conjunta que continua fora desse caminho. O simulador verifica novamente a origem antes de cada efeito, sem transação distribuída entre os bancos. Após uma falha com reserva, o protocolo preserva a operação para decisão independente. Não há retomada, publicação ou abertura real de PR editorial.

## Reprodução e evidência

    node --require ./tests/no-network.cjs --test tests/editorial-simulation.test.cjs

A suíte de 20 casos sem rede inclui notícias e eventos, bloqueios por competência e estado, alteração da revisão do ciclo, revogação durante a operação, reconciliação e repetição. Os 100 testes anteriores foram executados separadamente na cópia local do site.

O job sandbox-real-driver executa tests/browser/review-ui.browser.cjs com Chromium e PostgreSQL descartável. A [primeira execução integrada](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49064363269) confirmou a notícia aprovada, a recusa da admissão devolvida, o bloqueio sem autorização, a sequência completa de dez estados simulados, a reabertura da conexão SQLite e a recusa de repetição. A consulta posterior do autor e a contagem original dos itens do catálogo também foram verificadas. O cenário de eventos está na suíte sem rede. O teste de navegador não reinicia a máquina nem usa serviços hospedados.

## Limites para qualquer implantação

Manter o modo local enquanto faltar uma fonte institucional de identidade e autorização para o executor, um desenho transacional para a persistência hospedada e validação independente da integração. Não usar as sessões sintéticas, a política de cinco minutos ou o diretório temporário como configuração de produção. Não reaproveitar o banco SQLite de testes anteriores. Para abandonar a alteração antes da integração, fechar a PR sem merge e preservar o resguardo.

# 03G.5Y — Rastreabilidade das recuperações

Base da [PR nº 78](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/78) em `04bf7a5acfc2a981f79c4b8c2c78b9ab5afd39e3`. Resguardo em `backup/2026-12-14-03g5y-recovery-history`. Desenvolvimento em `dev/03g5y-recovery-history`. Alteração restrita à central local de ensaios, com dados sintéticos.

## Consulta pelo autor

Em **Histórico administrativo**, abra **Histórico de recuperações**. Cada linha liga uma versão de origem à versão 1 de outro rascunho. A numeração identifica os rascunhos do autor na ordem de criação. O mesmo número permite seguir uma sequência de recuperações. Os números de registro dentro de cada seção se referem à posição na versão de origem, mesmo que a ordem atual tenha mudado.

A consulta identifica a seção, o campo, o idioma e a escolha feita em cada conflito. Também distingue as alterações compatíveis, as não selecionadas e os bloqueios de vínculo ou identidade. O estado da origem no momento da recuperação fica separado do andamento posterior. As duas listas de versões mostram datas em UTC, situação e motivo padronizado de cada decisão disponível. Para ler o conteúdo, consulte a versão no catálogo de propostas.

O autor deve conferir o novo rascunho e enviá-lo separadamente para revisão. Nenhuma aprovação ou autorização anterior é transferida. A recuperação não publica conteúdo nem altera os cadastros vigentes.

## Persistência e limites

- A central em `tools/admin-center` compara as versões e interpreta as escolhas. O navegador não fornece o vínculo nem o conteúdo final. O serviço em `tools/content-review/draft-service.cjs` usa a sessão verificada.
- A função de `tools/content-review/recovery-history-candidate.sql` compartilha o bloqueio por autor com as gravações e submissões. Confere titularidade, caminho, versão mais recente, revisão de ciclo de vida, situação e integridade da origem. A decisão da proposta é relida sob bloqueio da submissão. A versão de destino e o vínculo são inseridos na mesma transação.
- A unicidade considera autor, rascunho e versão de origem, revisão de destino e resumo do conteúdo resultante. Uma repetição não cria outra versão 1, mesmo após edições posteriores do destino. Resultados diferentes continuam permitidos. Essa regra não deduplica criações manuais ou recuperações de outras origens.
- A tabela guarda referências às duas versões, estado inicial, resumo da comparação e códigos das escolhas. Não duplica nomes, biografias ou valores de campos. A consulta recupera os pareceres das submissões correspondentes e verifica o resumo da evidência. A numeração exibida é local. O banco confia no servidor para o cálculo da comparação e a validação editorial.
- A instalação ocorre apenas na preparação do PostgreSQL descartável em `tests/integration/local-pg-fixtures.sql`. A relação persiste enquanto esse banco existir. Não há reconstrução retroativa, sincronização entre instalações ou política nova de retenção. A retenção futura deverá considerar as chaves estrangeiras que protegem as versões relacionadas.

## Validação e reversão

A cópia local passou nos 194 testes de `node --require ./tests/no-network.cjs --test tests/*.test.cjs`. O [primeiro ciclo no GitHub](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49215699113) passou nos quatro trabalhos, com 493 casos no núcleo. O Chromium demonstrou a recusa da repetição, a consulta depois do reinício, a revisão independente e a separação de perfis. O histórico foi conferido em 360, 390, 430, 768, 1280 e 1440 px. Firefox, WebKit e aparelhos físicos ficaram fora deste ensaio.

A verificação complementar em `tests/integration/recovery-race.cjs` exercita duas gravações concorrentes, leitura por outro titular, alterações inválidas e uma segunda recuperação a partir da versão 2. O teste de lógica em `tests/draft-recovery.test.cjs` verifica as escolhas opostas de dois idiomas num conflito. Consulte a execução associada ao último commit da PR para o resultado consolidado.

Antes de integrar, é possível encerrar a PR e voltar à base da nº 78, descartando somente o banco temporário do ensaio. Após eventual integração, reverter o código por PR e tratar qualquer dado persistente separadamente. Nenhuma migração hospedada, conta real, integração ou publicação faz parte do pacote.

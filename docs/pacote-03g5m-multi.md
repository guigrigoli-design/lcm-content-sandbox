# 03G.5M — Notícias e eventos na fila do executor

A PR parte da nº 66 em `9edb408b639c132d510fedd1a356ac63d815a953`. A referência de resguardo é `backup/2026-12-12-03g5m-multi`. A branch de trabalho é `dev/03g5m-multi`.

## O que conferir

Em terminal interativo com Node.js 24, execute `node tests/integration/executor-demo-local.cjs` no sandbox. Use o endereço local e o código temporário indicados. A sessão dura até cinco minutos. Não compartilhe o código.

1. Confira as quatro diferenças da notícia. Marque a confirmação e selecione o evento. A confirmação deve ser desmarcada.
2. Confira o horário e a ativação do evento. Simule apenas o evento. O histórico da notícia deve continuar vazio.
3. Simule a notícia e atualize a fila. O resumo deve indicar duas conclusões. Cada item deve mostrar dez etapas e impedir nova execução.
4. Encerre a sessão e finalize o servidor com Ctrl+C. A demonstração usa dados fictícios e SQLite temporário.

## Resultados e limites

Os 37 testes locais de simulação e da fila passaram com `node --require ./tests/no-network.cjs --test tests/*.test.cjs` na cópia de trabalho com as três suítes deste fluxo. Na árvore completa, o comando inclui também as demais suítes. O ensaio HTTP local confirmou dez etapas por item. O [primeiro ensaio integrado](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49065539816) passou em Chromium e PostgreSQL descartável, com duas aprovações, uma devolução, troca de seleção, revogação, reabertura do SQLite e recusa de repetição. Consulte os checks da revisão final para o resultado após inclusão dos novos testes.

Dois consoles em conexões locais distintas disputaram a mesma proposta. Apenas um registrou a simulação. Em outro teste, o processo auxiliar terminou após registrar a reserva e as etapas anterior e posterior à árvore simulada. O segundo item pôde ser concluído. A reconciliação exigiu um perfil independente e a versão exata do histórico. O registro de três etapas ficou preservado, sem retomada automática.

O resumo reflete a última consulta dos itens atribuídos. Atualize a fila para consultar alterações feitas em outro console. Itens bloqueados omitem categoria e histórico. A decisão de reconciliação continua no serviço de teste. A interface do executor apenas exibe o resultado. Permanecem fora do ensaio a coordenação distribuída, credenciais institucionais, política definitiva de retenção e qualquer publicação.

Para reverter antes da integração, encerre a demonstração e retorne à base da PR nº 66. Nenhuma alteração hospedada precisa ser desfeita.

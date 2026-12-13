# 03G.5N — Reconciliação de simulações

Base da PR nº 67 em `5b1c8a1a1491549b7e36071a888f3b6f7dbd60d0`. A referência de resguardo é `backup/2026-12-13-03g5n-reconciliation`. A branch de desenvolvimento é `dev/03g5n-reconciliation`.

## Como conferir o painel

Na raiz do sandbox, execute `node tests/integration/reconciliation-demo-local.cjs` com Node.js 24 em terminal interativo. Abra os dois endereços locais em janelas separadas. Cada página aceita apenas o seu próprio código temporário. Não compartilhe os códigos. As sessões duram até cinco minutos.

1. Na janela do executor, confira as duas operações pendentes. Nenhuma admite repetição.
2. Na reconciliação, abra Notícias. Há três registros e o último efeito é a árvore simulada. Selecione **Interrupção confirmada**, marque a conferência e confirme a decisão.
3. Abra Eventos. A quarta etapa indica falha na versão. Selecione **Falha confirmada** e registre a decisão após a conferência.
4. Atualize a fila do executor. As duas operações devem aparecer como reconciliadas, com os históricos originais. Confira a decisão e o horário UTC na janela de reconciliação.
5. Encerre as duas sessões. Ctrl+C finaliza o servidor e remove os dados temporários.

## Critério de decisão

A fila contém apenas operações atribuídas e acessíveis. Um item ausente pode estar fora da autorização vigente. Diante de divergência, deixe a operação pendente e atualize a fila. O servidor rejeita motivo incompatível, comentário livre, confirmação reutilizada ou alteração da sessão ou do histórico. Uma resposta inconclusiva exige consultar novamente a fila antes de decidir.

A decisão confirma a ocorrência registrada. Ela não conclui a operação interrompida, não gera nova execução e não publica conteúdo. O executor consulta o resultado após atualizar a fila. O serviço verifica a designação vigente e exclui autor, revisor editorial e executor da decisão. A impressão digital detecta alterações entre a leitura e a confirmação. Ela não certifica a origem de um banco previamente adulterado.

## Verificação e limites

Execute `node --require ./tests/no-network.cjs --test tests/*.test.cjs`. A cópia local das quatro suítes do fluxo passou nos 49 casos. O ensaio HTTP confirmou rejeição de código cruzado, registro das duas decisões, bloqueio de repetição e encerramento. A automação de navegador em sandbox-real-driver usa duas sessões Chromium e históricos sintéticos em SQLite. A demonstração cria os dois estados diretamente no diário de teste. O cenário de saída de processo faz parte da suíte de concorrência do pacote anterior.

A autenticação institucional, a operação entre servidores, a retenção definitiva e a integração hospedada permanecem fora deste pacote. Para descartar a demonstração, encerre o processo e retorne à base da PR nº 67. Nenhuma reversão hospedada é necessária.

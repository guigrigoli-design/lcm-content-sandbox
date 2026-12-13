# 03G.5O — Gestão de designações no sandbox

A base é a PR nº 68 no commit `87dd715d4018343a1fa5b5fe29803112fd6aa198`. A referência de resguardo é `backup/2026-12-13-03g5o-governance`. O trabalho está em `dev/03g5o-governance`.

## Demonstração local

Na raiz do sandbox, execute `node tests/integration/governance-demo-local.cjs` em um terminal interativo com Node.js 24. Abra o endereço local indicado e informe o código temporário. A sessão de teste dura até cinco minutos. Não compartilhe o código.

1. Confira os três registros iniciais de Notícias. Os perfis 1, 2 e 3 exercem respectivamente revisão, execução e reconciliação.
2. Selecione o perfil 1 como executor de Notícias. Deixe o início vazio e escolha um término futuro em UTC. A conferência deve indicar conflito com a revisão em vigor.
3. Troque a categoria para Eventos. Informe um início futuro e um término posterior. Confira a proposta e cancele. Os três registros originais devem permanecer.
4. Repita o passo anterior e confirme. O histórico passa a exibir a designação agendada. O início em branco produz uma designação vigente a partir da confirmação.
5. Confira e confirme a revogação. Atualize o histórico e observe os dois horários e os responsáveis. A revogação preserva o registro original.
6. Encerre a sessão e use Ctrl+C para remover os dados temporários.

## Regras do ensaio

O gestor não pode designar a si próprio. O painel impede que uma pessoa acumule funções na mesma categoria em períodos sobrepostos. O início está incluído e o término excluído. Períodos contíguos e categorias diferentes são admitidos. Essa regra é uma proposta para validação institucional. A tela mostra o estado da última consulta. Use **Atualizar** para acompanhar mudanças de vigência ou decisões de outra sessão.

A conferência vale para uma única confirmação na mesma sessão. Mudanças no histórico detectadas na nova consulta exigem nova conferência. A verificação transacional impede designações conflitantes gravadas pelo painel no mesmo diário. A designação constitui uma condição de acesso. As permissões específicas de cada operação continuam a ser verificadas separadamente.

## Evidências e limites

As cinco suítes locais do fluxo passaram em 66 casos com `node --require ./tests/no-network.cjs --test tests/*.test.cjs`. O ensaio HTTP confirmou a criação imediata, recusa de repetição, revogação e encerramento. A suíte do navegador verifica também agendamento, cancelamento, conflito e atualização do histórico em Chromium. Consulte os resultados do GitHub Actions da revisão correspondente para o conjunto completo.

Os perfis são sintéticos e o diário SQLite é temporário. Não há integração com contas reais, coordenação entre servidores, política definitiva de retenção ou alteração de ambientes hospedados. Para descartar a demonstração, encerre o processo e retorne à referência da PR nº 68.

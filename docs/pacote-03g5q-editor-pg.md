# 03G.5Q — Editor trilíngue e persistência da central

A base é a PR nº 70 no commit `ef0493128e27c8b5895b1b4ff1757041a43887b3`. A referência de resguardo é `backup/2026-12-13-03g5q-editor-pg`. O trabalho está em `dev/03g5q-editor-pg`.

## Percurso no ambiente descartável

A central usa os serviços de rascunhos, ciclo de vida, fila e decisões do editor institucional. No ensaio, a central e o editor anterior acessam o mesmo PostgreSQL local descartável com identidades fictícias. O conjunto integrado cobre os catálogos de Notícias e Eventos. A edição incide nos registros da cópia do catálogo, com o identificador do evento preservado.

1. Em **Minhas propostas**, escolha um novo rascunho ou edite uma versão privada. Os campos traduzíveis têm entradas em português, inglês e espanhol. Os demais campos pertencem ao registro inteiro.
2. Salve para criar uma versão privada. A conferência para envio é separada. O servidor vincula categoria, identidade do rascunho, versão e base à sessão.
3. No perfil de revisão, atualize o painel e confira o conteúdo integral. A decisão aprova o texto conferido ou exige ajustes. Uma devolução permite editar a versão vigente e criar a próxima, preservando a decisão anterior.
4. Atualize o histórico do autor. A fila de execução continua sujeita à autorização específica. O processo pai do ensaio fornece a autorização para uma única proposta já conferida. O navegador não concede essa autorização.

## Evidências e reprodução

A tarefa sandbox-real-driver do fluxo de testes prepara o banco local e executa `node tests/browser/review-ui.browser.cjs`. O teste em `tests/browser/central-pg-flow.cjs` inicia o processo isolado de `tests/integration/central-pg-worker.cjs`, encerra-o e inicia um novo processo duas vezes. O PostgreSQL permanece ativo ao longo desse ensaio. Os códigos de acesso mudam a cada inicialização.

O [primeiro ensaio integrado](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49136958448) comprovou leitura nos dois sentidos, recuperação dos três títulos, aprovação da versão 2, consulta após novo reinício e dez etapas de simulação. A revisão seguinte acrescenta o cenário de devolução de evento e testes de versão, alteração de competência e repetição. Os testes locais das sete suítes do fluxo passaram nos 83 casos com `node --require ./tests/no-network.cjs --test tests/*.test.cjs`. Consulte o resultado da revisão final na PR.

## Limites e reversão

O modo PostgreSQL é exclusivo do ensaio automatizado no sandbox. O comando de demonstração do pacote 03G.5P continua em memória. O diário de simulações e as designações continuam no SQLite temporário. O painel atualiza os indicadores por consulta. A integração não abrange todas as seções institucionais, contas reais, publicação ou migrações hospedadas.

Para descartar o pacote antes da integração, encerre o ensaio e retorne à referência da PR nº 70. O processo de teste remove os arquivos temporários e a infraestrutura de testes descarta o banco no fim da tarefa.

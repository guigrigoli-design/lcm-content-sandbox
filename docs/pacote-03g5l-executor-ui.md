# 03G.5L — Fila local do executor

Base da PR #65 em b3670367a4020b99773af5622d004ac8e73403c3. Cópia de referência em `backup/2026-12-12-03g5l-executor-ui`. Desenvolvimento em `dev/03g5l-executor-ui`.

## Demonstração

Na raiz do sandbox, com Node.js 24 em terminal interativo, execute `node tests/integration/executor-demo-local.cjs`. Abra o endereço 127.0.0.1 mostrado no terminal e informe o código temporário no formulário. Mantenha o código fora de relatórios e capturas. A sessão dura até cinco minutos.

Selecione a notícia fictícia. Confira três títulos e uma descrição alterados. Marque a caixa e confirme a simulação. Confira as dez etapas e reabra o item após atualizar a fila. A opção de simular deve desaparecer. Encerre a sessão e use Ctrl+C para fechar o servidor e remover o diretório temporário. Para repetir desde o início, reinicie o comando.

## Escopo e verificação

A demonstração usa uma proposta em memória e SQLite temporário. No ensaio automatizado, Chromium percorre a criação e a decisão com PostgreSQL descartável e abre um contexto separado para o executor. O teste verifica a revogação antes da confirmação, cancelamento, teclado, seis larguras entre 360 e 1440 px, histórico e encerramento da sessão. O processo reabre o SQLite e tenta repetir a operação. Consulte o resultado de sandbox-real-driver para a revisão em análise.

O servidor de teste atribui itens e rótulos sintéticos. A conferência compara registros por posição e campos por idioma. Alterações na ordem podem aparecer como várias diferenças. A confirmação é de uso único e depende da versão, base e autorização vigentes. A fila oculta detalhes de itens bloqueados. Notícias e eventos têm cobertura de lógica. O ensaio de navegador usa notícia. A admissão devolvida continua excluída.

A interface não integra autenticação institucional nem escreve no GitHub. O ensaio não define retenção, designações definitivas ou coordenação entre servidores. Para descartar o pacote, encerre o processo e retorne à base da PR #65. Nenhuma migração ou reversão hospedada é necessária.

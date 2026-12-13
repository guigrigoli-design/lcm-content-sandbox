# 03G.5R — Cobertura editorial da central

A base é a PR nº 71 no commit `75257d61bdc4a94ed21706e5ee2bafc5e9f1d987`. Referência de resguardo em `backup/2026-12-13-03g5r-catalogs` e trabalho em `dev/03g5r-catalogs`.

## O que muda

O autor abre **Minhas propostas** e seleciona a categoria. O editor trabalha sobre uma cópia dos registros existentes. Salvar gera um rascunho privado. O envio exige conferir o conjunto de registros. O revisor designado pode aprovar ou devolver para ajustes. O autor acompanha a decisão pelo histórico.

| Categoria | Conferência no ensaio |
|---|---|
| Apresentação institucional | Três idiomas e conversão entre quebras de linha e a marcação já admitida pelo editor |
| Domínios de pesquisa | Descrições trilíngues e imagens, com títulos e códigos protegidos |
| Pesquisadores | Função e seleção entre os três domínios |
| Coordenadores | Biografia e preservação da ordem |
| Pesquisadores eméritos | Biografia em três idiomas |
| Publicações científicas | Título e domínio, com downloads protegidos |
| Teses e dissertações | Título, ano numérico e preservação de downloads |
| Iniciação científica | Orientadores, documentos e alunos em grupos separados |

Os domínios são Ciência, Tecnologia e Inovação, Preparo e Emprego e Ambiente Estratégico. O formulário de alunos não oferece domínio. A validação também recusa um domínio inserido diretamente no conteúdo de um aluno. A passagem para pesquisador permanece em fluxo próprio.

## Limites e testes

Os oito catálogos adicionais permitem editar os registros existentes. Não há inclusão, exclusão, migração de alunos ou publicação nesse percurso. A revisão pode ser designada para os dez catálogos. Execução simulada e reconciliação continuam restritas a Notícias e Eventos. A lista de designações utiliza SQLite temporário. O banco PostgreSQL descartável contém rascunhos, propostas e decisões.

A prova integrada é executada em sandbox-real-driver pelo roteiro `tests/browser/central-pg-flow.cjs`. O [primeiro ensaio](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49138651788) completou a revisão das oito categorias com dados fictícios. A revisão seguinte acrescenta uma nova inicialização da central e verifica a recuperação das oito decisões, mantendo o banco ativo. O teste verifica também os limites de categoria do painel de gestão.

Na cópia de trabalho, as oito suítes locais passaram nos 103 casos com `node --require ./tests/no-network.cjs --test tests/*.test.cjs`. O conjunto completo está nos resultados da PR. A demonstração interativa em memória permanece separada do ensaio PostgreSQL.

Para descartar o pacote, encerre o ensaio e retorne à base da PR nº 71. Nenhuma alteração de esquema, credencial ou ambiente hospedado exige reversão.

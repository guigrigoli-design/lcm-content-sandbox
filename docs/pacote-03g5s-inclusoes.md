# 03G.5S — Inclusão de registros na central

Base da PR nº 72 em `7bcb36eb8d1b6b338a18beec5a4e2a6bc6569320`. Referência de resguardo em `backup/2026-12-13-03g5s-inclusions`. Desenvolvimento em `dev/03g5s-inclusions`.

## Roteiro do ensaio

Em **Minhas propostas**, abra o catálogo ou uma versão privada editável e use **Incluir**. Preencha os campos da nova ficha. As imagens são selecionadas entre os arquivos aprovados. Para descartar uma ficha ainda não salva, use **Descartar esta inclusão**. Para preservar as alterações, selecione **Salvar rascunho**. O envio para revisão exige conferir o conteúdo integral. A decisão continua separada da autorização de execução.

A proposta pode reunir várias inclusões no mesmo catálogo, inclusive tese e dissertação juntas ou orientador, documento e aluno de iniciação científica. A validação editorial admite até 20 registros alterados por proposta. A apresentação e os domínios não admitem acréscimo de registros.

| Registro | Critério de duplicidade na seção |
|---|---|
| Pesquisador, coordenador, emérito, orientador ou aluno | Número do currículo Lattes |
| Notícia | Título em português |
| Evento | Título em português, dia, mês e horário |
| Publicação | Endereço da referência ou combinação de título, ano e autoria |
| Tese ou dissertação | Endereço do arquivo ou combinação de título, ano e pesquisador |
| Documento de iniciação científica | Endereço ou combinação de título, ano e data |

Esses critérios são hipóteses para homologação. Os textos de comparação ignoram variações de acento, caixa e espaços. Links são comparados sem fragmento. A checagem abrange a cópia do catálogo em edição e as inclusões em outras versões atuais de rascunhos ativos do mesmo autor e da mesma base. Não estabelece unicidade transacional entre autores ou sessões concorrentes. A validação de referências confere formato e permissões locais, sem consultar sites externos.

O servidor calcula o próximo código de evento e a próxima ordem de coordenação com base no maior valor do catálogo em edição. O contador de downloads começa em zero. Os valores existentes permanecem protegidos. Pesquisadores e publicações usam exclusivamente os domínios 1, 2 e 3. Alunos permanecem sem domínio. Se o Lattes de um novo pesquisador já estiver entre os alunos da base, a inclusão direta é recusada para preservar o fluxo de migração.

## Evidências e limites

As nove suítes da cópia local passaram nos 129 casos com `node --require ./tests/no-network.cjs --test tests/*.test.cjs`. O [primeiro ensaio no Chromium](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49139704723) gravou onze registros em oito propostas, submetidas a revisão no PostgreSQL descartável. A revisão complementar confere o bloqueio entre rascunhos e a identificação dos onze registros no histórico após reiniciar a central.

A funcionalidade integrada é testada em sandbox-real-driver. A demonstração em memória do pacote 03G.5P não usa o PostgreSQL. Execução simulada e reconciliação permanecem restritas a Notícias e Eventos. Não há contas institucionais, publicação ou alteração hospedada neste ensaio. Para descartar o pacote antes de integrar, encerre o ensaio e retorne à base da PR nº 72.

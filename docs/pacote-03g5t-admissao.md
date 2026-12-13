# 03G.5T — Migração de alunos na central administrativa

A base é a PR nº 73, em `345b924c75eb35dc05e727154e08fe5a87477b18`. O resguardo está em `backup/2026-12-13-03g5t-admission` e o desenvolvimento em `dev/03g5t-admission`.

## Roteiro da central local com PostgreSQL descartável

1. O autor abre **Migração de alunos** e escolhe uma ficha de iniciação científica. A central reaproveita nome e Lattes. O cadastro de aluno continua sem domínio.
2. O autor escolhe o domínio 1 (Ciência, Tecnologia e Inovação), 2 (Preparo e Emprego) ou 3 (Ambiente Estratégico), preenche a função em português, inglês e espanhol e seleciona uma fotografia do catálogo autorizado de pesquisadores.
3. Depois de salvar o rascunho, o autor abre **Conferir**. A proposta prevê a saída de um aluno de `data_ic.json` e a inclusão de um pesquisador em `data_researchers.json`. As quantidades exibidas são projeções. A biografia, a função anterior, o ano, a data de ingresso e a fotografia original permanecem na ficha de origem vinculada à versão.
4. O autor confirma o envio. Em **Revisar migrações**, outro participante, designado para os dois catálogos, confere a proposta e aprova ou devolve para ajustes. A correção cria outra versão. O histórico registra as decisões. O autor pode consultar cada ficha em **Migração de alunos**.
5. A aprovação encerra o ensaio. Nenhum cadastro público muda e nenhuma conta é criada. A simulação de execução continua limitada a notícias e eventos.

## Integridade e limites

O servidor verifica a revisão da base e a identidade da ficha. O serviço de transferência recusa colisões por nome normalizado ou número do Lattes. A lista exclui alunos com rascunho ativo do autor ou submissão em análise ou aprovada visível nessa base. As verificações não estabelecem exclusão transacional entre autores, processos concorrentes ou outras propostas editoriais. A designação institucional definitiva e a retenção de dados continuam pendentes.

A integração fica restrita ao processo de teste com dados fictícios. Os módulos em `tools/admin-center` usam os serviços existentes de rascunhos, versões e decisões. A demonstração em memória não recebe o novo módulo. O teste não comprova a gravação atômica dos arquivos no repositório institucional. Essa etapa exigirá autorização própria, verificação de conflitos e tratamento conjunto dos dois arquivos.

## Evidências e reversão

O comando `node --require ./tests/no-network.cjs --test tests/*.test.cjs` passou nos 134 casos locais, inclusive cinco casos adicionais de integridade e permissão em `tests/central-admission.test.cjs`.

O [primeiro ensaio integrado](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49142390484) registrou ADMISSION_REVIEW_OK e ADMISSION_RECOVERY_OK no Chromium, com devolução da versão 1, aprovação da versão 2 e recuperação após reinício. A revisão final amplia o ensaio em `tests/browser/admission-central-flow.cjs` para conferir a disposição das duas fichas em seis larguras e os dados da versão aprovada após reiniciar. Os resultados da revisão final ficam vinculados ao commit da PR. A cobertura se limita ao navegador automatizado, sem aparelho físico.

Não houve implantação, migração hospedada ou aprovação de integração. Antes de integrar, basta encerrar o ensaio, descartar a base temporária e voltar à branch da PR nº 73. Após eventual integração, a reversão de código deverá ocorrer por PR, sem reescrever o histórico.

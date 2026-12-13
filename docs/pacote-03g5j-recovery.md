# 03G.5J • Recuperação do histórico e plano de consolidação

Auditoria em 12/12/2026, horário de Washington. O [inventário](inventario-03g5j.md) identifica as 149 branches e 91 PRs encontradas antes da intervenção. Os repositórios são independentes. Um número de PR sem o nome do repositório é ambíguo.

## Base de trabalho

| Finalidade | Repositório e revisão | Situação observada |
|---|---|---|
| Site institucional | lcm-eceme main 1d04d278528f770bf098d28b4e778600e14f3c6b | Merge da PR 22 do site |
| Simulações 03G.5D a 03G.5I | [lcm-eceme PR 28](https://github.com/guigrigoli-design/lcm-eceme/pull/28) em f30b763c30b763875b4aec4c3f1144e9efc113e9 | 9 commits à frente da main do site, sem atraso. PRs 23 a 28 encadeadas em rascunho |
| Base do sandbox | lcm-content-sandbox main fe1188dea41866db08af7be0b0d0e63a57c7a0de | Merge da PR 5 do sandbox |
| 03G.5A | [PR 61](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/61) em 3f2726e9b54698bf5a4e281c09edaac80ea4b6be | Fila e inspeção |
| 03G.5B | [PR 62](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/62) em 62a7df97f5da918cfa35230a6e308988db5b9962 | Decisão imutável |
| 03G.5C | [PR 63](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/63) em 5b9104c4fda24b8f587d1ce92f81f8acc61d1324 | Interface. 103 commits à frente da main do sandbox, sem atraso |

A PR 28 do sandbox é o preflight 03F.1. A PR 28 do site é a auditoria 03G.5I. A história anterior foi encontrada por comparação de SHA e código no sandbox.

## Dependências do sandbox

- PRs 8 a 10 partiram de main e suas pontas não são ancestrais da 63. Os 24 caminhos modificados aparecem na 63, oito idênticos e 16 modificados. Não reaplicar as três PRs em bloco.
- PRs 11 a 17 cobrem a taxonomia, IC, apresentação, central e editores. PRs 18 a 27 cobrem revisão ampliada e admissão. PRs 28 a 48 cobrem migração, interfaces, sessão e reserva. Entre 11 e 48 cada PR após a primeira aponta para a anterior.
- A PR 49 tem destino main, porém seu histórico inclui a ponta da 48 e mais 26 commits. As PRs 50 a 63 encadeiam-se sobre a 49. As pontas de todas as PRs 11 a 62 são ancestrais da 63. A relação de ancestralidade não comprova homologação nem autorização de merge.
- As PRs 6 e 7 contêm ferramentas e documentos locais. Os 18 caminhos delas estão ausentes da 63. Manter a revisão externa separada. As PRs 3 e 4 são controles negativos. Não integrá-las por número sequencial.

## Diagnóstico da interface

No commit original, a [execução 49055834400](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49055834400) falhou no teste de autor e revisor com PostgreSQL descartável. O teste separado de navegador [49055834408](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49055834408) passou, mas não cobre sozinho a submissão em questão. O diagnóstico em branch separada reproduziu a espera de 30 segundos pela confirmação da primeira proposta. A expressão do transporte original aceita letras minúsculas e barras. Os caminhos review-queue e review-decisions contêm hífens. O teste de regressão reproduz a rejeição do transporte original.

O ajuste aplica uma lista de seis caminhos exatos ao JavaScript servido somente com --review-ui no ensaio descartável. Preserva o arquivo de transporte original, o método POST, a mesma origem, a recusa de redirecionamento e a omissão de credenciais de navegador. O teste registra apenas rota conhecida, código HTTP e resultado padronizado. Não registra corpos, tokens nem identidades.

A [execução 49063637585](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49063637585) do commit c15c8efbe12b16ac3bea98bc84054c81b9b7c328 aprovou os quatro jobs. O caso com Chromium e PostgreSQL descartável confirmou a submissão pelo autor, aprovação editorial e devolução da admissão pelo revisor, consulta pelo autor, preservação dos catálogos e saída da sessão. O workflow geral de navegador do sandbox não é acionado pela branch desta auditoria.

## Decisão de integração

Manter o desenvolvimento da interface na linha da PR 63 e a main do site como referência pública. Os 18 caminhos do incremento 03G.5D–I do site estavam ausentes na revisão 03G.5C. Quatro dependências adicionais têm blobs diferentes. O writer fixa inclusive o repositório de destino. Não mesclar histórias, copiar executores ou trocar essa constante para testar.

1. Validar a correção da interface no ambiente descartável e preservar os motivos padronizados. A aprovação editorial continua sem autorizar execução ou publicação.
2. Criar em alteração separada um adaptador de leitura para as propostas editoriais de notícias e eventos. Obter autor e revisor do registro confiável no servidor. A consulta comum informa a relação com a proposta e não fornece todos os dados do autor. Não relaxar a autorização de inspeção para um terceiro executor.
3. Preservar ID da submissão, tipo, ID do rascunho, versão, revisão de ciclo, base, decisão, revisor e motivo. Rejeitar versão desatualizada, arquivada, devolvida, rejeitada, sem confirmação ou sem designação vigente. Distinguir contentDigest do JSON canônico, evidenceHash da decisão e o digest do plano que inclui caminho, base e conteúdo. Recalcular cada um segundo seu contrato. Não renomear campos como equivalentes.
4. Ensaiar o mesmo percurso com quatro atores sintéticos e autorização específica. O sandbox usa PostgreSQL e duas identidades no teste 03G.5C. O simulador do site usa SQLite. Não compartilhar bancos, tokens ou dados reais. Manter a admissão IC fora do executor editorial de arquivo único. Preservar IC sem domínio até a transferência e os três domínios de pesquisadores.
5. Repetir as suítes independentes e os testes integrados antes de qualquer promoção. As seis suítes locais da PR 28 do site passaram nos 100 casos desta auditoria. Isso não constitui teste de interoperabilidade.

Resguardo backup/2026-12-12-03g5j-review-ui. Desenvolvimento dev/03g5j-recovery no sandbox. Para abandonar o ajuste, fechar a PR sem merge e manter o resguardo. Nenhum procedimento desta auditoria requer migração hospedada ou publicação.

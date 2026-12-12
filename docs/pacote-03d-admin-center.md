# Pacote 03D.6 — central administrativa unificada (candidato exclusivamente sintético)

Data: 10/12/2026. Escopo: protótipo de integração em \`guigrigoli-design/lcm-content-sandbox\`, partindo de \`dev/03d-institutional\` (PR #13, SHA \`228ac112680fa85ddc9848cb8ea44401732ef038\`). **Não é implementação ou publicação no repositório institucional** \`guigrigoli-design/lcm-eceme\`. A PR é empilhada, em Draft e sem merge. Nenhum convite, autenticação, alteração de regras, credencial, App ou acesso remoto de escrita são criados.

## Decisão de integração

Os protótipos 03D.1–03D.5 possuem fixtures próprias, incompatíveis entre si como bases operacionais (por exemplo, conjuntos independentes de pesquisadores/publicações/domínios). O candidato 03D.6 constrói **um snapshot sintético consolidado** (\`tools/admin-center/fixtures.js\`) e usa os modelos já homologados para aplicar todas as mutações. Assim, \`researchers\`, \`publications\`, \`ic.students\` e \`domains_info\` passam a participar de um mesmo inventário dinâmico, sem contagens calculadas sobre cópias divergentes. Isso **não reconcilia nem migra dados reais**; a integração institucional exigirá revisão individual, classificação e migração prévia das publicações legadas e dos dois alunos de IC ainda sem domínio.

O modelo central em \`tools/admin-center/model.cjs\` mantém o snapshot original imutável, cópias defensivas nas leituras, atualizações transacionais em memória e validação transversal de vínculos. São aceitos exclusivamente os três domínios oficiais (ID 1, 2 e 3; títulos oficiais trilíngues imutáveis):
1. Ciência, Tecnologia e Inovação;
2. Preparo e Emprego;
3. Ambiente Estratégico.

As atualizações de pesquisadores, publicações e alunos de IC recalculam o mesmo inventário. Ordem de coordenadores, downloads históricos, títulos e IDs de domínios e registros não modificados permanecem intactos. A edição de apresentação preserva literalmente os idiomas não alterados, convertendo apenas quebras de linha dos textos modificados. Alterações em um módulo não sobrescrevem outro. A validação ocorre antes da troca do estado corrente; em caso de erro, nenhuma alteração parcial é aplicada.

## Interface e limites

Servidor local \`node tools/admin-center/serve.cjs\`, no endereço \`http://127.0.0.1:4189/\`. Exclusivamente GET, rotas de arquivos previamente enumeradas, Host restrito a loopback, CSP \`connect-src 'none'\`, sem HTML arbitrário, sem conexões externas ou gravação. Browser carrega somente os módulos existentes e o integrador; não usa npm, Docker ou credenciais. Os rascunhos desaparecem ao fechar a página.

Seções com edição local: apresentação PT/EN/ES; pesquisadores; coordenadores; eméritos; três domínios (descrição e imagem); publicações; teses; orientadores, documentos e alunos pesquisadores de iniciação científica. A interface permite prévia textual por idioma, inclusão apenas onde previamente permitida, alteração controlada de registros existentes, descarte por seção e descarte global.

**Notícias e eventos são inventariados como somente leitura**, usando fixtures sintéticas do sandbox. Seus editores e a interface autenticada de publicação não foram integrados neste pacote; o trabalho anterior relativo a gates e aprovação humana não se converte em autorização de publicação. Título de boas-vindas, e-mail, endereço, mapa, redes sociais, rodapé e rótulos da navegação continuam fixos e fora do escopo editorial.

A central dispõe de revisão consolidada por seção, operação e campos modificados. A exportação \`lcm-admin-center-synthetic-review-v1\` é explicitamente não executável: \`syntheticOnly=true\`, \`requiresHumanReview=true\`, \`writeEnabled=false\`; não inclui \`path\`, \`baseSha\`, \`content\`, \`token\`, \`actorId\` ou aprovação, nem é envelope aceito pelo executor. Nenhuma ação GitHub/Supabase está conectada.

## Testes e critérios de aceite

Executar:

\`\`\`sh
node --require ./tests/no-network.cjs --test tests/admin-center.test.cjs
node --require ./tests/no-network.cjs --test tests/*.test.cjs
node tools/admin-center/serve.cjs
\`\`\`

Cobertura: snapshot transversal; alterações de pesquisadores/publicações/alunos com contagem refletida; domínios imutáveis; validação e rollback atômico; preservação dos idiomas; links e metadados legados; isolamento de notícias/eventos; ausência de inclusão automática de domínio; descarte independente/global; exportação não executável; host e rotas restritos; scripts sem sinks HTML ou APIs de rede. CI mantém os dois jobs originais e o bloqueio de rede nos testes Node. **Os testes automatizados não substituem homologação em navegador real**, testes de UX e acessibilidade, nem a revisão humana independente.

## Pendências institucionais (não executadas)

- Classificação individual de 65 publicações legadas e 2 alunos de IC, com atribuição expressa dos domínios sem inferência por subárea.
- Plano de importação/exportação de dados institucionais, controle de revisão, resolução de conflitos, autorização por função e auditoria persistente.
- Definição de editor seguro de notícias/eventos, integração de dados reais e verificação de outros textos institucionais fixos.
- Testes funcionais reais em navegador, regressão de renderizadores, build e acessibilidade.
- Revisão independente, autorização formal de merge e processo separado de promoção à produção. Nenhum desses controles foi dispensado.

Reversão: não integrar a branch de desenvolvimento. O \`main\` dos dois repositórios e a publicação vigente permanecem preservados.

# 03G.8B — Inventário completo e regressão pública offline

Base PR 121, 0f8fcd65cb6912b6d14f3ca4ecff160ed89b707e. CI 49614951910: quatro jobs aprovados, 643/643 testes de núcleo, incluindo cinco testes da reconciliação. Nenhum merge. Escopo: somente sandbox e leitura do GitHub.

## Evidências observadas

Na revisão institucional 1d04d278528f770bf098d28b4e778600e14f3c6b, o conector retornou os hashes Git de todos os 79 ativos listados: 23 textuais previamente fixados e 56 PNG agora identificados individualmente. Os PNG retornaram prefixo base64 compatível com assinatura PNG; não foi recalculado o hash dos bytes pelo conector nem decodificada integralmente cada imagem. Nenhuma imagem, dado bibliográfico ou cadastro real foi copiado para o sandbox. Novo manifesto docs/03g8b-public-asset-pins.json fixa os 79 blobs; a lista pública original é preservada. O empacotador anterior passa a comparar todos os bytes lidos da árvore Git com os pins independentes, além do hash da própria árvore. Mantém as duas versões em memória, devolvendo cópias dos buffers.

Na inspeção direta, foi executado o código dos dois validadores fixados sobre os dez buckets reais, após aplicação em memória da classificação de publicações previamente aprovada. Dez buckets antigos e dez propostos aceitos, referências de mídia local listadas em 10/10. Limitação: o ambiente JS do conector não disponibiliza o URL WHATWG nativo; para o diagnóstico utilizou-se um adaptador restrito a URLs HTTP(S) com host ASCII e caminho/query/fragmento, suficiente para os formatos observados, mas sem normalização WHATWG integral. Essa inspeção não equivale à execução do utilitário em Node, não substitui validação nativa de URL nem prova segurança em navegador. Não registrar a montagem ou navegador como aprovados.

## Ensaio de regressão

public-regression.cjs utiliza o clone local institucional autorizado, previamente disponível, sem fetch/clone, sem checkout, sem pipeline do site. As duas distribuições são montadas pelo utilitário 03G.8A atualizado, conferindo os 79 hashes, validação nativa dos dez buckets antes/depois, classificação e preservação dos metadados. Compara byte a byte e exige que somente data_publications.json e js/content-safety.js mudem. Carrega os 12 scripts públicos na ordem HTML em contextos VM Node separados, com URL nativo e fetch em memória exclusivamente para os dez JSON permitidos. Verifica que todos os buckets foram efetivamente carregados (não fallback vazio), que 65 publicações, 43 pesquisadores e dois alunos IC são preservados e que login legado permanece desativado. Compara SHA-256 de 45 renderizações (12 rotas/views e 3 subviews CNP para cada idioma PT/EN/ES); inclui as duas rotas restritas em manutenção. Não executa dependências CDN nem inspeciona layout. Não imprime conteúdo, apenas contagens, diferenças de caminhos e estado. Teste offline usa fixture sintética para verificar funcionamento do comparador e rejeição de perda de registros, alteração indevida ou drift. A fixture não é o portal real.

public-browser-regression.cjs acrescenta roteiro funcional Chromium: dois contextos isolados, assets fornecidos em memória por interceptação Playwright sem servidor e sem tráfego para DEV/PROD. Exige dependências locais previamente instaladas no clone autorizado, Alpine 3.13.3 e Playwright; não instala nada, não executa npm scripts do site. Injeta exclusivamente a cópia local de Alpine para a URL CDN correspondente e bloqueia os outros recursos externos (Tailwind, fontes, ícones, imagens externas), portanto não é ensaio de layout/estilo, de CDN real ou de rede hospedada. Usar ambiente offline para impedir tráfego de fundo do navegador. Exercita 42 renderizações (10 menus públicos, 3 subviews CNP e manutenção do pesquisador, em três idiomas), navegação, contagens, ausência de login/senhas, ausência de armazenamento local, ausência de erros de página e exclusão de rotas de arquivos não autorizados. Compara HTML normalizado por Chromium mediante hashes; não registra dados pessoais nem screenshots. Não alega que o ensaio já foi executado.

## Reprodução autorizada

A partir de clone local do sandbox na branch dev/03g8b-public-regression, com Node 22 e clone institucional separado contendo o commit fixado:
```
node tools/content-review/dev-integration/public-regression.cjs /caminho/absoluto/do/clone-institucional
node tools/content-review/dev-integration/public-browser-regression.cjs /caminho/absoluto/do/clone-institucional
```
No Windows, fornecer caminho absoluto entre aspas. O segundo exige dependências/Chromium já instalados. Não criar credenciais cross-repo nem copiar dados reais para sandbox. Não rodar worker:build, worker:dry-run, worker:upload ou pipelines autenticados. Sem clone institucional acessível no runtime atual, a execução integral local e a regressão real do Chromium ficam pendentes. A CI do sandbox exercita somente a fixture sintética e invariantes documentais. Revisão independente do candidato integrado e condições H1/H2 ainda pendentes.

## Próxima decisão

03G.8C: preparar composição seletiva pública/privada em sandbox, sem expor assets privados nem alterar o site; não apresentar candidato como aprovado até execução da montagem e regressão reais, revisão independente e requisitos P01–P12. Permanecem NO-GO para alterações hospedadas; não houve acesso DEV/PROD, merge, deploy, alteração de usuários, convites, configuração ou migração.

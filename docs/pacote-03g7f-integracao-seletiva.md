# 03G.7F — Preparação seletiva da integração (sem implantação)

Base PR 110, commit c1752343ef91aa8e259120564fbae018edc547a5; PR institucional 29, candidato 0b674180eadf2b8ccabd66192029bda567bc136a. Autorização existente: exclusivamente leitura DEV. Não acessar PROD, não alterar o repositório institucional, não fazer merge, não publicar, não provisionar funções, papéis ou bindings. G04 permanece parcial, G05–G10 pendentes. Este pacote é preparatório, não a integração hospedada.

## Comparação do catálogo DEV

docs/03g7e-dev-catalog-fingerprints.json preserva 21 hashes SHA-256 observados na auditoria real de 15/12/2026 (15 rotinas, 3 políticas, 1 índice, 2 gatilhos); somente metadados, nenhum dado individual. O ensaio 03G.7E de PostgreSQL descartável é ampliado para comparar cada objeto com a reconstrução das cinco migrações versionadas, antes de instalar o candidato. Emite DEV_CATALOG_COMPARISON com versão remota/local e resultados equal/different/missing_local/extra_local. O teste exige integridade do inventário; divergências são evidências a reconciliar, não falhas automaticamente atribuíveis ao DEV, nem permissões de alteração. A equivalência de fingerprints depende da representação de catálogo, versão PG e resolução de nomes; não substitui a análise de ACL/owner/semântica. O resultado está condicionado à nova CI; não há nova consulta remota neste pacote.

## Seleção

docs/03g7f-selective-integration.json fixa 19 arquivos do sandbox: 13 módulos de servidor (incluindo contratos JWT/identidade/autoridade/sessão, checkpoint, fila, recibo, transporte e dependências), um validador compartilhado, três ativos privados (HTML, JS e CSS) e dois arquivos de dependências. Não é uma lista de arquivos aprovados para copiar: todos os módulos com gates de ensaio permanecem restritos. O novo teste confere blobs e dependências literais relativas (não substitui bundle analysis), separação de ativos e impedimentos. Dependências Node/pg e adaptação ESM/CJS devem ser verificadas no runtime definitivo. SQL dos sete componentes permanece no inventário histórico 03G.7A; não incorporar scripts descartáveis como migrações de DEV. Exclusão de fixtures, testes, relatórios, runners locais, SQL e configs de ensaio da distribuição pública.

## Compatibilidade com o site

Inspeção de main: build-static.cjs e test-dist.cjs utilizam lista de ativos públicos e validação de bytes. Preservar essa fronteira e não inserir interface administrativa no dist público. Propor entrypoint DEV isolado, rotas privadas verificadas e resposta fail-closed antes de qualquer exposição. Não copiar js/content-safety.js do sandbox: seu blob 84f1d1a275ba86bc79a9a6464b2c7511b32ae274 difere da main institucional 6ec05dcfd6bd06e579b8b2e2fa9133f1d6e496aa. A diferença de hash não comprova regressão; avaliar o candidato institucional e a semântica das validações antes de decidir adaptação, preservando conteúdo público e domínios. Não substituir public-assets.json, scripts de build ou wrangler.jsonc institucional por arquivos da fixture. O pipeline worker-pipeline.cjs do perfil authenticated exige configuração PROD e verifica Auth PROD inclusive em build; não executá-lo sob autorização DEV. Não executar npm scripts de upload/dry-run que acionem a verificação PROD. Nenhum build do site foi executado neste pacote.

## Sequência necessária

1. Obter evidências E07–E11 do painel, mantendo credenciais ocultas; reconciliar E03/E12 e fingerprints. Nenhuma autorização adicional implícita.
2. Definir arquitetura de provedores reais de JWT/JWKS, identidade autoritativa, autoridade humana e revogação; resolver a janela transacional entre grant e commit.
3. Criar candidato DEV separado, adaptar dependências e validações, manter lista de ativos públicos original, proteger HTML/JS/CSS privados no entrypoint, adicionar testes de não exposição. Não converter gates local-test em modo remoto por simples troca de strings.
4. Projetar migrações novas e suspensão específicas, reconciliadas ao catálogo real; revisar permissões e rollback. Nenhuma execução até autorização de escrita específica e revisão independente aplicável.
5. Homologação integrada e publicação controlada somente após portões G01–G10 satisfeitos conforme escopo autorizado.

Próximo passo: verificar CI da comparação e do inventário; tratar discrepâncias observadas; obter evidências restantes sem bloquear o trabalho offline necessário. O pacote não define quem emite grants nem habilita convites. Nenhuma alteração em DEV/PROD ou main.

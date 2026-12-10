# Pacote 03D.5 — conteúdo institucional (candidato sintético)
10/12/2026. Fonte institucional somente leitura: lcm-eceme main 1d04d278528f770bf098d28b4e778600e14f3c6b. data_intro.json é objeto pt/en/es (2213/2218/2321 caracteres; 10 tags br por idioma, sem outros elementos HTML nem quebras LF). renderHome usa LCMContent.intro para escapar texto e preservar exclusivamente br. Conteúdo original não copiado.

## Editor
Apresentação trilíngue em texto simples com prévia textual, edição em memória, validação e relatório de alterações por idioma. Converte br histórico em quebra para edição; mantém representação original exata de cada idioma não modificado, inclusive retorno ao texto original. Novas quebras são convertidas para br; rejeita tags inseridas no texto, campos extras, traduções vazias e caracteres de controle; respeita limite de 12000 caracteres do JSON após conversão. Não interpreta HTML na prévia, usa textContent. Não traduz automaticamente. Exporta relatório sintético não executável, sem envelope do writer. Não grava dados, não faz chamadas de rede. Fixtures fictícias.

## Inventário de conteúdo fixo (somente leitura)
- view_home.js: título Bem-vindo fixo (PT em todos os idiomas).
- view_contact.js: rótulos de e-mail/endereço, e-mail institucional, endereço, links de Instagram/LinkedIn/YouTube e iframe de mapa.
- index.html: title, identidade visual e rodapé institucional com ano fixo.
- app_core.js: menuLabels/uiLabels, rótulos de navegação e mensagens de interface; não tratar como texto editorial livre.
Esses itens não foram migrados nem disponibilizados para edição. A eventual extração para dados requer contrato explícito, validação de endereços e links, revisão de mapa/iframe e internacionalização, build e testes dos renderizadores. Não alterar autenticação, navegação, identidade visual ou configurações externas. A apresentação é o único conteúdo editável neste módulo.

## Registro e testes
Base PR #12 1cab49b02f9307d44cea1d47d71804f902739ab7; backup/2026-12-10-pre-03d-institutional; dev/03d-institutional; PR empilhada sobre dev/03d-ic. Executar node tools/institutional-content/serve.cjs e abrir http://127.0.0.1:4188/. Sem npm, Docker, Supabase ou credenciais. Seis rotas GET explícitas, loopback, CSP sem conexão externa. Ctrl+C encerra. Testes: node --require ./tests/no-network.cjs --test tests/institutional-content.test.cjs (9 testes de modelo, handler simulado e sintaxe). Navegador real, integração dos módulos e revisão independente pendentes. Nenhum merge, convite, App, alteração de rulesets, escrita remota pelo executor ou intervenção institucional/hospedada. Reversão: não integrar branch.

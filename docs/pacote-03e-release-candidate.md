# LCM — versão candidata integrada 03D/03E
## Estado e escopo
Revisão de código homologada: 4be9b603731b0be49e441f3965e874f42b292406. Repositório exclusivo de sandbox: guigrigoli-design/lcm-content-sandbox. CI 48650733349: 147 testes Node aprovados, journal PostgreSQL descartável aprovado. CI 48650733371: 13 cenários Chromium, zero erros JS e requisições externas. Não é homologação de produção. PRs 11–26 abertas em Draft e não integradas. A revisão final deve considerar o diff acumulado contra main, não apenas o último diff incremental. 
## Inventário de revisões
| PR | Escopo |
|---|---|
| 11–13 | Três domínios, IC, apresentação trilíngue |
| 14–17 | Central, browser, editorial, migração aprovada e IC sem domínio |
| 18–21 | Gate ampliado, ensaio, executor, journal e reconciliação |
| 22–25 | Admissão conjunta, interface, histórico, executor e observador |
| 26 | Testes integrados candidatos |
## Regras institucionais vigentes
Somente três domínios: 1 Ciência, Tecnologia e Inovação; 2 Preparo e Emprego; 3 Ambiente Estratégico. Alunos de IC sem domínio até admissão formal. 65 publicações classificadas pelo mantenedor: 24/19/22, não por equivalência de subárea. Sem exclusões ordinárias, alterações de contadores ou identificadores protegidos. A admissão é proposta de dois arquivos no mesmo commit, com histórico privado reservado antes de mutação.
## Reprodução independente
Em checkout descartável da revisão acima, Node 22: `node --require ./tests/no-network.cjs --test tests/*.test.cjs`. Chromium: instalar Playwright 1.56.1 e Chromium conforme workflow sandbox-browser.yml; executar `node tests/browser/admin-center.browser.cjs`. PostgreSQL 17 descartável: reproduzir passos em .github/workflows/sandbox.yml, nunca apontar para banco hospedado. Interface local: `node tools/admin-center/serve.cjs`, abrir 127.0.0.1:4189. Nenhum dado real ou token deve ser usado nesses testes.
## Critérios de revisão
- Confirmar schema, preservação de metadados, proteção de IDs e downloads, validação de links e ativos, idiomas e acessibilidade.
- Testar identidade, AAL2, revogação, autorização em cada etapa, dependências confiáveis e impossibilidade de injetar payload de execução.
- Inspecionar limites, canonicalização, hashes, isolamento de namespaces, allowlists de rotas, payloads, credenciais, redirecionamentos e ausência de merge.
- Verificar SQL: grants, RLS, SECURITY DEFINER, ownership, search_path, atomicidade local, concorrência, estados terminais e recuperação de falhas. Não confundir atomicidade de commit com transação distribuída.
- Verificar observação de commit, diff, blob, base, PR e reconsulta; ausência de ref não prova ausência de efeito. Decisão humana não autoriza retry ou publicação.
- Revisar minimização, retenção, acesso autorizado e tratamento do histórico acadêmico; não copiar fichas para issues ou logs.
- Registrar achados com severidade, arquivo/linha, cenário reproduzível e recomendação. Aprovação depende da correção e nova CI; não autoriza promoção.
## Bloqueios de implantação (todos abertos)
1. Construir adaptadores reais de autenticação/snapshot/ativos e endpoints; integrar interface ao backend.
2. Adaptadores reais PostgreSQL, identidade e credenciais segregadas; revisão dos grants e das políticas de retenção.
3. Proteção de branches e limites efetivos do GitHub App; não alterar regras nem instalar App sem autorização.
4. Executar migração bibliográfica com bytes originais da revisão aprovada e validar os renderizadores públicos conjuntamente; validar demais arquivos institucionais.
5. Homologar ambiente de staging com dados e credenciais de teste, sem conexão com produção, incluindo falhas e rollback.
6. Revisão independente da versão completa após ajustes de desenvolvimento, conforme decisão do mantenedor.
7. Autorização explícita de integração e promoção, plano de rollback e verificações pós-implantação.
## Sequência proposta
Próximo pacote: integração operacional candidata em sandbox, começando pela compatibilidade do snapshot institucional e migração sem escrita; depois adapters e endpoints isolados. Consolidar uma única versão para revisão após esses ajustes. Não fechar PRs históricas, fazer merge, alterar convites, usuários, App, Supabase hospedado ou produção nesta etapa.

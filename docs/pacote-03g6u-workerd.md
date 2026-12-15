# 03G.6U — Fronteira Fetch em workerd

Base PR 99: abda43c30189929d22efd272f126dccd2c02c1aa. CI anterior 4/4; 107 testes de integração PostgreSQL, cinco testes HTTP e marcador AUTHENTICATED_HTTP_UI_OK confirmados.

## Decisão arquitetural

A fronteira Node de 03G.6T usa http, fs, conexão loopback e prazo da instância; esses recursos não são transplantados para um Worker. O contrato de resposta foi extraído para http-protocol.cjs, compartilhado pelas duas fronteiras. A nova worker-boundary.mjs usa Request, Response, streams, TextDecoder e TextEncoder. Não há estado mutável por usuário no escopo global.

A documentação Cloudflare indica que requisições podem atingir instâncias distintas, e memória volátil não é durável: https://developers.cloudflare.com/workers/best-practices/ ; https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/ ; https://developers.cloudflare.com/workers/runtime-apis/handlers/fetch/ . Portanto NÃO reutilizar o mapa de sessões do roteador 03G.6S em um Worker distribuído para decisões. A fronteira aceita apenas list e read (consulta de comprovante), com checagem autoritativa por requisição. open, save, write e logout estão bloqueados: no centro atual open altera estado volátil de preparação, logout depende de invalidação durável. Não se afirma integração integral do roteador stateful no workerd.

## Segurança e escopo

POST /console, origem HTTP loopback fixa 127.0.0.1:18766 no ensaio, Host correspondente, Origin exata, Bearer único compatível com Headers (valores combinados com vírgula são rejeitados), nenhum cookie/CORS, JSON estrito e corpo transmitido incrementalmente até 8192 bytes, resposta até 300000 bytes e contrato compartilhado. Não confiar em headers de proxy como prova de identidade. A semântica de cabeçalhos brutos do Node não é idêntica a Headers; acesso de borda e autenticação real seguem pendentes. A fronteira não autentica sozinha: dispatch é provedor confiável. Não há listener próprio, configuração hospedada, Durable Object, D1, KV, binding remoto ou autorização de escrita.

O entrypoint do ensaio está em tests/integration, com marcador LCM_REHEARSAL, origem fixa e configuração sem workers_dev/preview_urls. Provedor fixture usa tokens constantes fictícios, relógio fixo, três atores sintéticos e comprovante pré-fabricado. Não é credencial, sessão real ou evidência de decisão PostgreSQL. Cada chamada refaz a identidade e a autorização da fixture. A CI local usa Wrangler fixado 4.171.1 e workerd, sem deploy. Não reutilizar esta configuração em DEV/PROD.

## Validação

Três testes offline verificam compartilhamento de contrato, rejeição de resposta inesperada/oversize, leitura limitada do stream, bloqueio fora do modo local e de mutações. O novo smoke local workerd verifica listagem de autor e revisor, leitura de comprovante sintético, revogação, escopo incorreto, credencial inválida, origem, cookies, formatos, tamanho, métodos, bloqueio de operações stateful e 12 consultas concorrentes intercaladas. As suítes Node, PostgreSQL e Chromium anteriores são mantidas. A aprovação depende da CI nova.

## Próxima etapa

Preparar decisão arquitetural de persistência da sessão operacional e checkpoint em ambiente distribuído. Comparar coordenação durável por sessão (Durable Objects) com estado transacional no PostgreSQL, sem duplicar a autoridade das decisões. Identidade JWT institucional, provedor autoritativo de autorização, autenticação Cloudflare Access, auditoria DEV em leitura, revisão independente, migrações próprias e autorização específica permanecem pendentes. Nenhuma alteração hospedada, em usuários, convites ou main.

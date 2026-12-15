# 03G.6T — Fronteira HTTP autenticada (ensaio local)

Base: PR 98, 54715a45b43162b6837315018082f0b6b6e8795f. CI anterior: 4/4, 575/575 núcleo e 107/107 integração. A branch candidata foi retomada após erro transitório na consulta de referência.

## Escopo

Servidor Node somente loopback IPv4 (127.0.0.1), porta efêmera, modo local-test, prazo máximo cinco minutos. Nenhum endpoint hospedado, TLS remoto, configuração Cloudflare ou migração. Reutiliza roteador 03G.6S, interface isolada do revisor e validação canônica dos conteúdos. A interface envia comandos com page=received; a leitura de autor permanece acessível pelo contrato HTTP mas não há nova interface de autor. Os quatro papéis indefinidos continuam bloqueados. O servidor de demonstração usa token aleatório e dados sintéticos, não Supabase Auth.

## Fronteira

- GET apenas cinco ativos previamente definidos, POST /console sem query; outros métodos/caminhos negados.
- Host e Origin exatos, endereço remoto loopback; rejeição de cookies, cabeçalhos de encaminhamento selecionados, credenciais duplicadas, Sec-Fetch-Site incompatível. Não habilita CORS.
- Authorization Bearer em cabeçalho único; JSON UTF-8 estrito, máximo 8192 bytes, sem compressão; campos conhecidos e valores escalares. Roteador valida forma exata e autorização.
- Máximo oito requisições em andamento por padrão; timeout de cabeçalho e socket; prazo absoluto da instância. Não é rate limiting distribuído, defesa DDoS ou cancelamento transacional.
- Respostas JSON limitadas a 300000 bytes, validação da representação serializada e formas esperadas por operação, conteúdo editorial conforme validador existente. Erros genéricos sem stack, tokens ou detalhes do banco. Cache-Control no-store, nosniff, no-referrer, CORP same-origin, CSP e DENY.
- Resposta ambígua de gravação: 409 WRITE_UNCONFIRMED, mayRetry=false. A interface consulta comprovante; não repete a decisão. Nenhuma garantia de cancelamento se o cliente desconectar ou a instância expirar durante uma transação.
- Código de teste digitado em campo de senha, retido em memória somente durante a sessão, sem persistência no navegador. Logout local não revoga Auth remoto.

## Ensaios

Cinco testes HTTP reais em loopback (separados do núcleo sem rede): origem, host, métodos, credenciais duplicadas, formato, UTF-8, tamanho fixo e chunked, compressão, limites de concorrência, respostas indevidas, proteção contra repetição e recuperação. O novo teste Chromium percorre a interface com dados fictícios, confirmação perdida, consulta de recibo, logout, quatro larguras e ausência de armazenamento local. Os testes existentes de PostgreSQL permanecem independentes. Não há ainda ensaio navegador–HTTP–identidade criptográfica real–PostgreSQL na mesma cadeia. A execução de CI é requisito para homologação.

## Reprodução local

Node 22, terminal interativo, sem credenciais hospedadas:

```sh
node tests/integration/authenticated-http-demo.cjs
```

Abrir o endereço loopback exibido e inserir o código temporário. Não compartilhar o código. Ctrl+C encerra o ensaio; a instância expira em cinco minutos.

## Próximos portões

Verificar CI; ensaiar fronteira no runtime candidato a Workers sem publicação, com adaptadores de identidade e autorização estritamente de teste. A integração do autor, persistência de sessão, verificação criptográfica institucional, autoridade dos demais papéis, autenticação de borda, auditoria DEV em leitura, revisão independente, migrações específicas e autorização de implantação continuam pendentes. Não remover as proteções de destino ou reaproveitar a fixture em DEV/PROD.

# 03G.7B — Verificação criptográfica de JWT em sandbox

Base PR 106, 7c80fe924c378e84a9ff32c65c9350c462788e4e; CI 49565831287: 4/4 grupos aprovados, 590 testes de núcleo. O manifesto 03G.7A permanece histórico e seus 40 artefatos fixados e cinco fixtures não foram alterados. Não há integração hospedada.

## Implementação

institutional-identity/jwt-verifier.cjs implementa o provedor verifyToken do contrato 03G.6R. Exclusivamente modo local-test, emissor fixo https://lcm-synthetic.invalid/auth/v1, audiência e role authenticated, AAL2, is_anonymous=false, sub e session_id UUIDs. Apenas ES256 (P-256) e RS256 (RSA 2048/3072/4096, expoente 65537), mediante allowlist configurada pelo servidor. Usa Web Crypto para importação JWK pública e verificação de assinatura sobre a mensagem JWS original; não implementa primitiva criptográfica própria. Nenhum fallback HS256/none, jku/x5u, chaves embutidas pelo cliente ou parâmetros críticos não reconhecidos. Não há alteração de chaves institucionais.

Limites: 16384 caracteres no token, três segmentos base64url canônicos, UTF-8 estrito, JSON sem duplicidade de membros inclusive nomes escapados, profundidade máxima 32. Cabeçalho admite somente alg/kid/typ (JWT, quando presente). Validar iat/exp/nbf quando aplicável, inteiros em segundos, exp > agora, iat <= agora, duração máxima configurável 60–3600s (padrão 900), sem tolerância temporal adicional. Verificação temporal antes e depois da assinatura. Chave selecionada por kid único no snapshot público (1–16 chaves), coerência de algoritmo/tipo, uso de assinatura e dimensões. Projeção final imutável contém somente userId/sessionId/aal/expiresAt em milissegundos; nunca concede papel humano. JWT_UNAVAILABLE é resposta interna genérica.

## Fonte de chaves e integração

loadKeys({issuer}) é um provedor confiável injetado pelo servidor. Cada verificação solicita novo snapshot e confere o emissor; não há cache local nem busca de URLs fornecidas pelo token. Uma chave removida do snapshot deixa de ser aceita na próxima verificação. Isso não implica revogação instantânea de um token já verificado, nem assegura frescor de JWKS remoto: implementação do transporte de chaves, origem TLS fixa, limites de resposta, cache/rotação controlados e comportamento de indisponibilidade permanecem pendentes. Nenhum endpoint real foi consultado. Chaves geradas durante os ensaios são efêmeras.

O contrato existente ainda exige fotografia autoritativa da sessão/perfil e autorização adicional. A fixture demonstra que claims user_metadata/app_metadata não alteram a competência derivada do perfil e que inativação impede revalidação. A integração operacional completa com o Worker/PostgreSQL ainda utiliza os provedores sintéticos anteriores: o novo ensaio criptográfico é separado, no mesmo runtime workerd, não uma substituição dos tokens dos ensaios 03G.6Y/Z.

## Ensaios

Seis testes offline (Node 22, sem rede) cobrem assinaturas reais ES256/RS256; confusão de algoritmo/chave; emissor, audiência, tipo de usuário, AAL, sessão e tempo; encodings, JSON ambíguo e duplicidade; rotação, chave inválida/privada e falha de provedor; gate local e projeção. O smoke workerd existente recebe um self-test fixo de vetores sintéticos e exige JWT_CRYPTO_WORKERD após comprovar ambas as assinaturas, remoção de chave e integração com o contrato de identidade. A configuração de workflow não foi alterada. Nenhum token, chave privada ou credencial institucional é persistido ou registrado. A CI nova é condição de homologação.

## Referências e decisões pendentes

Documentação consultada em 2026-12-15:
- https://supabase.com/changelog.md
- https://supabase.com/docs/guides/auth/signing-keys
- https://supabase.com/docs/guides/auth/jwts
- https://supabase.com/docs/guides/auth/jwt-fields
- https://supabase.com/docs/guides/auth/sessions
- https://developers.cloudflare.com/workers/runtime-apis/web-crypto/

O Supabase documenta suporte a chaves assimétricas e JWKS; para projeto com assinatura simétrica legada, recomenda verificação pelo servidor Auth. Não inferir o algoritmo real do LCM nem migrar chaves automaticamente. Confirmar emissor, projeto, algoritmo e política de sessão durante a auditoria DEV autorizada. A política estrita deste ensaio (aud string, kid obrigatório, 900s, zero tolerância, JWK limitado) é candidata, não prova de compatibilidade com todos os tokens emitidos pelo projeto real. Provedor remoto e leitura autoritativa de Auth continuam necessários, assim como Cloudflare Access, autorização humana e revisão independente.

G01: implementação criptográfica experimental submetida à CI; portão institucional permanece pendente. Próxima etapa 03G.7C: contrato de autorização por competência com escopo, autoridade, validade e revogação, sem presumir quem exerce os papéis humanos ainda não definidos. Sem SQL novo, alteração de perfil, convite, main, merge, publicação ou acesso DEV/PROD.

## Revisão corretiva da CI 49568232140

Três grupos aprovados, inclusive núcleo e integração PostgreSQL; sandbox-workerd falhou apenas no novo GET /jwt-selftest (409), após todas as consultas e recusas anteriores. A issue pública workerd #6892 (https://github.com/cloudflare/workerd/issues/6892) descreve propriedades opcionais JWK enumeráveis com valor undefined em exportKey. A fixture espalhava o objeto nativo diretamente, ao contrário do JWKS JSON esperado pelo verificador, que rejeita campos não permitidos. Esta é uma causa provável, a confirmar pela CI corretiva. Corrigida a fixture para serializar e desserializar o JWK público antes de fornecer o snapshot; não alterado jwt-verifier.cjs, algoritmos, política de claims ou rejeição de campos privados. Acrescentado sétimo teste de núcleo: objeto nativo com campos ausentes é recusado, representação JSON normalizada é aceita e valores privados/simétricos concretos continuam recusados. O self-test passa a registrar somente a etapa fixa em que ocorreu falha, sem token, chave ou conteúdo. Nenhuma atualização de versão Wrangler, alteração de workflow ou afrouxamento de autenticação. G01 e 03G.7C permanecem condicionados à nova CI.

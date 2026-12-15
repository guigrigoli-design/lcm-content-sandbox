# 03G.7F.2 — Verificação criptográfica de Cloudflare Access (ensaio local)

Base PR 112, 9be7dead659412eef66f577f77e5631a14f9cebc; CI 49590877475: quatro grupos aprovados. Sem alteração dos artefatos fixados nas auditorias anteriores.

## Contrato

Novo dev-integration/access-verifier.cjs, exclusivamente local-test, emissor sintético https://lcm-access-synthetic.invalid e audiência sintética de 64 caracteres a, ambos fixados no código. Valida o JWT de aplicação apresentado em Cf-Access-Jwt-Assertion. Não aceita cookie ou cabeçalho de e-mail como prova, nem utiliza issuer, kid, jku ou x5u do token para determinar destino de rede. Web Crypto RS256 com RSA 2048/3072/4096 e expoente 65537; cabeçalho estrito, JWK público com alg/use coerentes, kid único, representação base64url canônica, JSON sem duplicidade, limites de tamanho e profundidade. Exige type app, audiência unitária correspondente, sub UUID e email com formato mínimo; exclui tokens de serviço (common_name/service_token_id presentes ou service_token_status diferente de false quando presente). A política candidata é deliberadamente mais estrita que o formato geral Access; confirmar claims e política reais de DEV antes de integração. Valida iat/exp/nbf antes/depois de assinatura, validade máxima padrão 3600 s, configurável até 86400 s, sem tolerância temporal. Não devolve email, JWT, permissões ou papel Supabase; somente accessSubject e expiresAt para uso interno, ou boolean de admissão. Falha genérica ACCESS_UNAVAILABLE/false.

O provedor confiável loadKeys({issuer}) entrega novo snapshot com issuer fixado e 1–16 chaves públicas. A retirada de uma chave impede a próxima verificação conforme o snapshot recebido; não prova revogação instantânea de sessão Access. Nenhum acesso ao endpoint remoto de certificados, cache, configuração de rotação ou política de MFA implementados. Nenhuma chave real utilizada.

## Duas camadas

A fixture conecta verifyAdmission à fronteira privada 03G.7F.1. O JWT de Access protege a leitura de ativos privados e a API; a API continua exigindo seu próprio bearer Supabase. O ensaio utiliza pares de chaves efêmeras independentes, RSA Access e EC Supabase; tokens não são intercambiáveis. O despacho de teste verifica criptograficamente o JWT Supabase, mas retorna fila sintética; não constitui cadeia com perfil vivo, grants e PostgreSQL real. A futura integração deve estabelecer explicitamente a correspondência entre o sujeito Access e a identidade institucional autorizada, sem presumir igualdade de UUIDs ou usar email/metadados como competência. As credenciais válidas isoladamente não garantem correspondência entre os titulares. Nenhum grant é emitido pelo verificador Access. Save/write continuam bloqueados na fronteira privada.

Cinco grupos de testes offline e self-test workerd existente (rota de teste fixa /access-selftest): assinatura, audiência/emissor, classe de token, assinatura/chave inválida, parsing, snapshot/rotação, expiração e separação criptográfica das duas credenciais, não leitura de ativos sem admissão. Marcador ACCESS_CRYPTO_WORKERD condicionado a sucesso. No self-test, o Request da fronteira privada é construído internamente; não é teste de trânsito real por Cloudflare, navegador ou rede hospedada. Sem nova dependência ou configuração de deploy. CI pendente.

## Referências e condições

Documentação oficial consultada em 15/12/2026:
- https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
- https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/application-token/
- https://developers.cloudflare.com/reference-architecture/design-guides/identity-gated-edge/

A documentação atual também oferece ctx.access em Workers; avaliar limitações relativas a Static Assets e Service Bindings antes de escolher a solução institucional. O ensaio explícito de JWT não determina essa escolha. A configuração real do Team Domain, AUD, políticas, cookies, cabeçalhos de proxy, identidade e proteção de rotas privadas permanece não verificada. A fronteira local rejeita cookies e certos cabeçalhos, portanto não pode ser implantada sem adaptação deliberada ao ambiente hospedado. Provedor remoto de chaves e observação de sessão precisam de validação própria. Próximo 03G.7F.3: compor as duas verificações com correspondência autoritativa de sujeitos e contratos de identidade/autoridade/sessão em sandbox; sem enfraquecer gates locais. E07–E11 e revisão independente seguem pendentes; nenhuma alteração DEV/PROD, main, usuários, convites, DNS, Access, recursos hospedados, merge ou publicação.

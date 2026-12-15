# 03G.7G.2 — Cadeia integrada Chromium–workerd–PostgreSQL (descartável)

Base PR 117, ffa30021f9982d4aab1fc5d425986765afaaf4ff. CI 49597161436: quatro grupos aprovados; núcleo 632/632, PostgreSQL 146/146, HTTP 5/5. Job 152730162780 confirmou EIGHT_COMPONENT_SUSPENSION_OK: oito fronteiras de rollback, commit conjunto e preservação dos registros.

## Ensaio integrado

O workflow adicional private-browser-worker-pg.yml instala Chromium e o driver bloqueado antes do teste incremental. Usa somente o repositório sandbox ID 1489289295, branches dev/03g7g* ou dev/03g7h*, PostgreSQL 17 descartável, loopback e banco lcm_local_increment. O workflow histórico fixado em 03G.7A não foi alterado. A variável LCM_PRIVATE_BROWSER_CI=yes ativa o ensaio na cadeia persistente, antes da retirada do grant de abertura. O job adicional exige os marcadores PRIVATE_BROWSER_WORKER_PG_OK e EIGHT_COMPONENT_SUSPENSION_OK e ausência do módulo temporário após o teste.

private-browser-run.cjs gera dois pares efêmeros (Access RS256 e Auth ES256), assina tokens dos atores sintéticos e cria temporariamente um módulo com somente chaves públicas, autoridade/revisão/HEAD e os três ativos verificados pelo empacotador. Não inclui tokens ou chaves privadas no módulo, nem o distribui. O processo Wrangler 4.171.1 inicia com --local, IP 127.0.0.1, porta 18771, seis bindings com IDs fictícios e DSNs sintéticas injetadas no ambiente mínimo do subprocesso, sem credenciais Cloudflare. O Worker não possui rota, workers_dev ou preview URLs hospedadas. A fixture SQL cria três logins sem elevação; leitores de vínculo/grant assumem exclusivamente os papéis NOLOGIN correspondentes, e leitor de identidade recebe execução de uma função de ensaio SECURITY DEFINER que consulta apenas os dois pares usuário/sessão sintéticos. Não é uma proposta de provedor institucional. A função é criada por administrador descartável e removida ao final, juntamente com o schema e logins exclusivos do ensaio; os registros persistentes e os papéis originais permanecem.

O Worker combina o verificador Access, verificador Auth, identidade viva consultada no banco, registro persistente, grants por operação, fronteira privada e adaptadores reais de fila/checkpoint/recibo. Cada novo leitor valida DSN local, identidade do banco/porta/role, usa transação read-only e fecha a conexão. Os três adaptadores editoriais reaproveitam o transporte existente. Nenhuma mutação editorial é habilitada.

## Evidências esperadas

1. Sem assertion, o ativo privado é negado; com JWT Access válido, a interface fixada é servida; relatório fora da allowlist é negado.
2. Par Access de revisor + Auth de autor é recusado; par correspondente recupera a proposta real do banco descartável. Save é recusado.
3. Chromium headless em viewport móvel carrega a interface real através do Worker local. O contexto de teste injeta o assertion Access apenas em requisições para a origem loopback e bloqueia outras origens. Isso simula a entrada do edge, não a autenticação real do Cloudflare.
4. A UI apresenta a proposta da fila real, limpa o campo de credencial, não armazena JWT em local/sessionStorage e não oferece comandos de escrita.
5. Downgrade do AAL2 para AAL1 da sessão sintética no banco bloqueia consulta com os mesmos tokens, limpa a UI e descarta a credencial. Restauração somente da fixture permite novo login; combinação cruzada é recusada também na UI.
6. Saída local e reload mantêm dados/credenciais descartados; nenhum recibo de decisão criado. O encerramento local não revoga a sessão real.
7. A suíte persistente continua a testar revogação concorrente de grant no processo Node e, depois, suspensão integrada dos oito componentes. O cenário de revogação de grant durante leitura no Worker/navegador ainda não é ensaiado; o downgrade é aplicado antes do refresh, não durante uma transação.

CI nova pendente. A nova cadeia utiliza transporte Hyperdrive local simulado, não túnel/cache/TLS do serviço hospedado; não comprova disponibilidade ou segurança de Cloudflare Access real, refresh/logout Supabase real, concorrência transacional de grants ou credenciais técnicas definitivas. A função de identidade privilegiada é fixture de dois usuários, não migração. Nenhuma consulta DEV/PROD ou alteração do repositório institucional, merge, publicação, configuração, usuário, convite ou migração. Próxima etapa após CI: consolidar evidências fixadas e protocolo da revisão independente (03G.7G.3); manter G08 parcial no ambiente hospedado e E07–E11 pendentes.

# 03G.6Y — Transporte Workers–PostgreSQL

Base PR 103: 4d485942897e23c3111f2fe092e4c5396ccbfc3e. CI anterior 4/4; 121/121 testes PostgreSQL, 5/5 HTTP e PERSISTENT_HTTP_UI_OK. A configuração wrangler.jsonc do repositório institucional main foi consultada (blob 01d51acdded8aa8002c036720bc8e7da1683fc50, compatibility_date 2026-12-07); não foi modificada.

## Decisão arquitetural

Candidato: Hyperdrive com cache desabilitado para TODAS as consultas administrativas, inclusive identidade/mandato/recibo, e três configurações segregadas por login técnico de banco. Nenhum binding hospedado criado. A integração direta sem cache no workerd local não emula o pool nem o cache do Hyperdrive gerenciado. O ensaio não testa TLS remoto, conectividade com Supabase, capacidade de pool, rotação de segredo ou falhas distribuídas reais. Consultar as referências oficiais antes de qualquer autorização de DEV:
- https://developers.cloudflare.com/hyperdrive/configuration/local-development/
- https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/node-postgres/
- https://developers.cloudflare.com/hyperdrive/concepts/how-hyperdrive-works/
- https://developers.cloudflare.com/hyperdrive/get-started/
- https://supabase.com/docs/guides/database/connecting-to-postgres

A versão pg 8.16.3 já fixada no lockfile do sandbox é compatível com o requisito mínimo documentado. Nenhuma alteração de dependências. Cada transação abre um Client, sem pool global de aplicação. O futuro Hyperdrive gerenciado poderá coordenar conexões; não adotar pool em cascata sem ensaio. A escolha do modo de conexão Supabase (direta ou pooler) dependerá da conectividade, restrições de rede, TLS verificado e confirmação de session_user/SET LOCAL/semântica de transações sob o pooler. Não cadastrar credenciais reais nesta branch.

## Implementação

worker-pg.mjs expõe interfaces connect/query/release compatíveis com os adaptadores existentes. Aceita somente modo local-test, DSN PostgreSQL IPv4 loopback 127.0.0.1:5432/lcm_local_increment, sem parâmetros ou fragmento, e logins lcm_queue_login, lcm_receipt_login e lcm_assessment_login estritamente vinculados à função. Não aceita DSN do navegador. Abre cliente por transação, encerra no release, erro genérico, sem retry. Os três adaptadores existentes passam a aguardar o encerramento; continuam verificando destino, session_user, current_user, ausência de privilégios elevados e a transação de leitura quando aplicável.

A fronteira Fetch persistente continua bloqueando save/write. Open usa a função de conferência do assessor com locks de revisão; não é uma transação SQL read-only, embora não grave decisão ou checkpoint. A fila e o recibo usam as credenciais de leitura separadas. O Worker de ensaio está exclusivamente em tests/integration, com marcador fixo, origem loopback, IDs de Hyperdrive fictícios, variáveis de conexão locais de fixture e sem credenciais remotas. Sua identidade/grant são sintéticos; as funções SQL validam as sessões/mandatos vigentes no banco descartável. Não habilitar o entrypoint em configuração institucional.

## Ensaios

Três testes de núcleo verificam bloqueio de destinos e troca de logins, cliente independente/encerramento e erros sem reenvio. O novo subteste real-driver inicia Wrangler local fixado 4.171.1 enquanto as funções PostgreSQL descartáveis estão ativas; cria decisão por Node no banco, consulta via workerd a fila de autor/revisor, proposta e status, recupera comprovante real, rejeita tentativa distinta/competência indevida, bloqueia mutações pelo Worker, revoga o mandato e confirma recusa. Finaliza o grupo de processos antes da suspensão integrada. CI pendente. Nenhum novo SQL ou alteração em perfis.

## Portões remanescentes

Validar a CI; confirmar o novo contrato com o runtime; preparar autorização institucional real, revogação de sessão, acesso de borda e revisão independente. Antes de eventual ensaio DEV: auditoria somente leitura de migrações/ACL/RLS/identidade, decisão formal de destino, TLS, cache desabilitado, limites de conexão e logs sem segredos; plano de suspensão e autorização específica. Não criar Hyperdrive real, binding, Worker ou migração a partir deste pacote. Próximo incremento: ensaio de fronteira de escrita no workerd com banco descartável, incluindo perda de commit e recuperação, somente após CI aprovada; nenhuma promoção institucional.

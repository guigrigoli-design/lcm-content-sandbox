# 03G.6R — Contrato de identidade institucional e preparação de DEV

Base sandbox: PR 96, commit 096428176b1dc013214d370d717bae127baeaf6b (4/4 trabalhos, 106/106 testes de integração). Base site: PR 29, commit 0b674180eadf2b8ccabd66192029bda567bc136a. Nenhum acesso ao banco hospedado neste pacote.

## Evidência no código institucional

As cinco migrações fixadas no manifesto 03G.6P definem exclusivamente researcher, coordinator e administrator; coordenador exige domínio e o índice lcm_single_administrator restringe o próprio papel, inclusive quando inativo. A autorização de administrador exige AAL2; a política incremental exige AAL2 também do revisor. O corte session_valid_after acompanha alterações de perfil, domínio e atividade. A reserva de convites v2 é vinculada à sessão. Não alterar essas regras nem reaplicar as migrações. A central local antiga usa verifyActor (administrator) para perfis sintéticos; não deve ser transportada para DEV como autenticação de todos os participantes.

## Matriz candidata de identidade, sem autorização operacional

| Competência | Elegibilidade proposta | Autorização adicional |
|---|---|---|
| Autor | administrador ativo, AAL2 | contrato vigente do serviço, escopo da proposta |
| Revisor editorial | pesquisador ou coordenador ativo, AAL2, distinto do autor | designação específica, versão, base, evidência e sessão |
| Executor | não definida institucionalmente | autorização própria de execução |
| Reconciliador | não definida institucionalmente | autorização própria, segregada da execução |
| Gestor | não definida institucionalmente | responsabilidade e limites formalmente aprovados |
| Emissor | não definida institucionalmente | autoridade humana, escopo de designação e supervisão, registro auditável |

A elegibilidade decorre do candidato D/E já testado, não de uma nova decisão institucional. Nenhum papel técnico de PostgreSQL é papel humano. O contrato não concede privilégios, não decide quem acumula competências, não autoriza autoaprovação e não cria segundo administrador. Os quatro últimos papéis permanecem bloqueados para integração institucional até decisão formal.

## Contrato implementado

institutional-identity/contract.cjs opera somente em local-test, com dois provedores confiáveis a implementar: verifyToken valida criptografia, algoritmo, emissor, audiência, validade, nbf e vínculo ao projeto; readCurrent retorna fotografia autoritativa de perfil, sessão e estado Auth vinculada ao par de identificadores verificado. O contrato valida AAL2 no token e no banco, atividade, domínio, corte, idade máxima, ociosidade, expiração, sessões simultâneas, banimento, anonimato e exclusão. Tempos são inteiros em milissegundos UTC; null no corte representa exclusivamente -infinity do PostgreSQL. Nenhuma informação de user_metadata determina autorização. A política de duração deve vir do servidor, não do navegador. Revalidate compara identidade, sessão, papel, domínio, corte e criação. Não fecha a janela entre revalidação e commit: serviço transacional ainda precisa validar sob o bloqueio apropriado.

A saída contém eligibleFor e authorization: not_evaluated. Não é token, grant, decisão, autorização para acionar manipuladores nem substituto de verifyActor. Nenhum consumidor hospedado é ligado ao contrato. A implementação de transporte, provedores reais e auditoria da origem permanecem pendentes.

Referências públicas consultadas: https://supabase.com/changelog.md ; https://supabase.com/docs/guides/auth/sessions ; https://supabase.com/docs/guides/auth/jwts . O vínculo de sessão deve ser confirmado no banco para operações sensíveis, além da validação de JWT.

## Roteiro de auditoria DEV somente leitura (não executado)

Pré-condições: confirmar identificador do projeto DEV por fonte autorizada, distinguir PROD, fixar commit/versão Worker implantada e bindings sem valores secretos, selecionar conexão de leitura aprovada. Em caso de dúvida, parar. Não usar a credencial de produção, não rotacionar chaves, não alterar configuração, não exportar usuários, tokens, senhas ou dados de sessão. Registrar somente metadados e contagens necessárias.

1. Cloudflare: inventário de Worker, versão, domínio, rotas, Access e nomes dos bindings; comparar com o código Git. Sem publicação.
2. Supabase: conferir identidade do projeto, versões e histórico de migrações; comparar os cinco nomes/hash do manifesto 03G.6P e divergências históricas DEV/Git do 03G.6B. Nunca inferir equivalência pelo timestamp.
3. PostgreSQL: transação READ ONLY com timeout; inventariar índice único, definição de funções e triggers, RLS, políticas, ACL efetivas, papéis, memberships, esquemas privados e existência das colunas de sessão exigidas. Não consultar conteúdo ou identidades individuais. Conferir somente contagens agregadas necessárias para a restrição de administrador único. Se não houver autorização de leitura, marcar não verificado.
4. Auth: inventariar configuração MFA, política de sessão, validade JWT e mecanismo atual de corte; nenhuma mudança em usuários, convites ou sessões. Confirmar se o login técnico candidato é viável em DEV, sem provisioná-lo.
5. Conferir backup e procedimento de recuperação por evidência documental; não restaurar nem criar backup sem autorização. Registrar data, responsável, método, evidências e discrepâncias, classificando cada item como confirmado, divergente ou não verificado.
6. Confrontar o resultado com a base Git; a divergência bloqueia o candidato. Preparar PR separada de integração, migrações próprias e teste de suspensão. Exigir aprovação independente e autorização específica antes de qualquer escrita ou implantação.

## Validação e limites

Seis testes offline cobrem precedência do perfil do banco, ausência de concessão de poderes, falhas de token e identidade, MFA, estado de conta, corte/idade/ociosidade, sessões concorrentes, mudanças de perfil e modo local obrigatório. Sem novas dependências, SQL, grant ou alteração de RLS. O roteiro não é prova de auditoria realizada. A próxima etapa deve criar o adaptador de transporte em ensaio e estabelecer a vinculação de uma autorização operacional a um responsável humano; não presumir a autoridade do emissor.

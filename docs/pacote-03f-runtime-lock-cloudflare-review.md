# 03F — lockfile fixado e verificação Cloudflare somente leitura

Lockfile obtido do job sandbox-real-driver 150337388098, run 48885302029, commit 2e98a3087796d1030da52973ba627901ef78c653. SHA-256 b693db880731390d798f8a5b99f956822f475e3e04f133ab52d855d929d59fae, 5692 bytes, pg 8.16.3 + 13 dependências transitivas (14 pacotes no total, inclusive opcional pg-cloudflare). Hash recalculado independentemente a partir dos bytes registrados. Todos os tarballs apontam ao registry público npm, possuem integridade SHA-512 e não declaram link local ou hasInstallScript. Isso não é auditoria de vulnerabilidades nem validação de licenças. CI agora usa somente npm ci com scripts desativados e confere hash e ausência de alterações no lockfile. Aprovação da nova execução ainda necessária.

## Inventário de infraestrutura — não alterar nada

Não há conector Cloudflare disponível nesta sessão; busca por plugin não retornou integração correspondente. A configuração candidata em tools/migration/wrangler.dev-static.candidate.json não comprova recursos reais. No painel da conta correta, verificar e registrar localmente:

1. Workers & Pages: lista de Workers; nome exato, existência de lcm-eceme-dev, lcm-eceme-prod, deployments ativos e versão com 100% de tráfego em PROD.
2. Settings / Domains & Routes de cada Worker: domínios, rotas, workers.dev e preview URLs. Confirmar que cienciasmilitares.org e quaisquer aliases PROD não estão associados a DEV.
3. DNS da zona: registros relevantes e associação de domínio, sem editar. Não confundir domínio personalizado com route.
4. Zero Trust / Access: existência de aplicação e política de acesso para um futuro hostname DEV. Ausência é bloqueio, não autorização para expor URL.
5. Settings / Variables and Secrets / Bindings: conferir nomes e separação por ambiente, sem revelar valores. Nenhum segredo PROD em DEV.
6. Confirmar projetos Auth DEV/PROD distintos e convites bloqueados. Não testar com dados reais no CI. Backend administrativo hospedado ainda não integrado.

Compartilhar apenas nomes de Workers, hostname público, estado das URLs, confirmação de políticas e versão ativa; ocultar IDs de conta, chaves, tokens, segredos e dados pessoais. Não clicar em Deploy, Promote, Add domain, Add route ou alterar DNS. Não provisionar antes de verificar e aprovar isolamento e arquitetura de backend. A preparação privada com clones reais segue pendente. O inventário de transferência ainda precisa de atualização final após CI.

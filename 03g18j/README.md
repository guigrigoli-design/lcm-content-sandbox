# 03G.18J — Conciliação conservadora por observação

Base: b9dc3745f44e7047c47aff7f033e15eebb401048 (03G.18I). Escopo exclusivamente sintético. O módulo não possui cliente HTTP, credencial, execução de merge ou upload, promoção ou reversão; é um contrato de validação de observações, não um adaptador operacional. PUBLICATION_BLOCKED.

## Fontes

- GitHub REST, Get/Merge a pull request: https://docs.github.com/en/rest/pulls/pulls . O SHA do merge de teste não comprova merge; o SHA enviado ao endpoint de merge protege a revisão do head, mas não constitui prova de revisão independente ou atomicidade distribuída.
- Cloudflare, Get Worker Version: https://developers.cloudflare.com/api/workers/versions/methods/get/ . Módulos recuperáveis com include=modules.
- Cloudflare, List Worker Deployments: https://developers.cloudflare.com/api/workers/deployments/methods/list/ . A primeira implantação é a ativa; a lista de versões e percentuais deve corresponder às evidências esperadas. O conteúdo de um Worker e o estado de tráfego são verificações distintas.
- Cloudflare, Create Worker Deployment: https://developers.cloudflare.com/api/workers/deployments/methods/create/ . A mensagem de anotação não é usada como chave de idempotência garantida.

## Semântica

1. Valida o PR sintético 149, comparação de commits, lista de alterações e bytes no head e merge. Um PR ainda aberto com merge_commit_sha não confirma incorporação. A observação real não é aprovação editorial.
2. Valida a forma documentada de resposta simulada de leitura de versão e seus bytes, permitindo apenas identificar versão existente. Não prova novo upload.
3. Valida snapshots simulados de deployments, incluindo ID anterior, ID reconhecido previamente, ordem e alocação integral. Sem ID reconhecido, mesmo o estado desejado observado não comprova autoria do efeito. Qualquer incerteza congela a repetição automática.
4. O modo observador não autoriza nenhum merge, nem no sandbox. O teste negativo local não demonstra negativa efetiva da GitHub App no endpoint remoto.
5. A captura observed-github.json é uma observação real de leitura pontual e contém exclusivamente dados fictícios. O endpoint /health é uma amostra, não prova percentuais ou IDs de deployment atuais. O token temporário de 03G.18F.1 foi revogado; nenhum novo acesso a API Cloudflare ocorreu. As respostas de Cloudflare nos testes são montadas localmente.

## Próximo portão real

Propor teste de negativa de merge com identidade nova, exclusivamente no repositório sandbox e alvo descartável protegido, sem bypass. O alvo deve ter uma PR sintética pronta e checks aprovados, de forma que a negativa possa ser atribuída à restrição de identidade, e não ao estado draft. Registrar baseline e readback do ref, PR e resposta. Não usar main para esse teste, dado o risco de sucesso inesperado. Qualquer alteração de ruleset, credencial/armazenamento ou privilégio novo demanda escopo e autorização específica antes de executar. Preservar PR 148, main de ambos os repositórios, DEV, PROD, usuários e convites.

Reexecução: node --test 03g18j/reconcile.test.cjs 03g18i/recovery.test.cjs 03g18g/fixture.test.mjs

Limites: a comprovação de revisão substantiva independente, autorização específica de publicação, atomicidade real, conciliação persistente do adaptador operacional e negativa real do endpoint permanecem abertas. O código atual não é instalável como serviço de produção.

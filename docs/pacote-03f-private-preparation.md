# 03F — preparação privada consolidada (Windows)

Pré-requisitos: Node.js 22, Git, dois clones completos e privados, sandbox na branch dev/03f-consolidated-preflight com revisão atual e arquivos rastreados intactos. main local institucional deve corresponder a 1d04d278528f770bf098d28b4e778600e14f3c6b. Não executar em CI com dados reais. Os hashes do inventário foram atualizados à revisão aprovada cc06ecd05314034173796b9efcb2c5803e8d3689; são inventário de revisão, não lista de implantação. O overlay ainda usa sua própria revisão fixada anterior e não contém o novo cliente institucional integrado ao editor. Não confundir pacote de preparação com release.

No PowerShell, dentro do clone sandbox atualizado:

```powershell
node --version
 git --version
node tools/migration/prepare-private.cjs "C:\\caminho\\lcm-eceme"
```

O comando verifica bytes dos módulos candidatos (inclusive finais de linha), referências Git e preflight real, gera migration candidate/rollback e overlay em dois diretórios temporários separados e retorna apenas contagens, revisão e caminhos privados. Não faz fetch, não instala dependências, não modifica clones, não publica, não aplica migração. Requer checkout com bytes originais (core.autocrlf=false ao clonar; não alterar configuração global nem descartar mudanças existentes). Se falhar, não avançar: anotar etapa, código e erro sem enviar registros ou credenciais. Pode deixar pacote temporário de etapa já concluída; remover privadamente após avaliação. main local não prova main remoto atual. O teste CI valida orquestração sintética, não executa procedimento real no computador. A aprovação depende do resultado PREPARATION_COMPLETE_NOT_DEPLOYABLE; não autoriza promoção. Não enviar diretórios ao chat ou CI. Restam lockfile transitivo, integração do editor ao novo contrato, configuração DEV isolada, pré-verificação real, revisão independente e autorização de implantação.

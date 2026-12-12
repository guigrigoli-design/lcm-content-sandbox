# 03F — preparação privada consolidada (Windows)

Pré-requisitos: Node.js 22, Git e dois clones completos, locais e separados, sem alterações rastreadas no sandbox. Usar branch dev/03f-consolidated-preflight e conferir revisão homologada. main local institucional deve corresponder a 1d04d278528f770bf098d28b4e778600e14f3c6b. Não executar em CI com dados reais. O manifesto fixa os hashes de referência; o overlay contém o cliente institucional local de preparação, com 20 arquivos, não um backend hospedado.

No PowerShell, dentro do clone sandbox:

```powershell
node --version
 git --version
node tools/migration/prepare-private.cjs "C:\caminho\lcm-eceme"
```

O comando verifica bytes dos módulos, referências Git e preflight, gera candidate/rollback e overlay em diretórios temporários e retorna contagens, revisão e caminhos privados. Não faz fetch, não instala, não modifica clones, não aplica, não publica. Checkout com bytes originais (core.autocrlf=false ao clonar). Não alterar configuração global nem descartar mudanças existentes.

Correção: comparação de status rastreado deve ser com string vazia, usando SANDBOX_TRACKED_CHANGES como mensagem (terceiro argumento). Revisão anterior rejeitava erroneamente worktree limpo. Teste de regressão usa Git descartável com arquivos sintéticos e verifica estado limpo, modificação rastreada e staged. Não foi enfraquecida a verificação. Erros com identificadores seguros são exibidos sem conteúdo institucional. Se falhar, anotar etapa/código sem enviar registros ou credenciais. Pode deixar pacote temporário de etapa já concluída. main local não prova main remoto atual. CI sintético não substitui preparação real. Status esperado PREPARATION_COMPLETE_NOT_DEPLOYABLE, sem autorização de promoção. Não enviar diretórios ao chat ou CI. Restam pré-verificação real, integração efetiva do backend, homologação DEV e revisão independente.

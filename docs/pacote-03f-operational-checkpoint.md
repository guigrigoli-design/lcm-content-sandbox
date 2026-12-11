# 03F — checkpoint de revisão e transição operacional

Revisão candidata validada em CI: 6d4eec174d7ffb19bdbab898de4824226071af31. Runs 48885682107 (push/core+PostgreSQL), 48885682058 (Chromium), 48885689181 (PR/core+PostgreSQL), todos success. Driver e transitivas fixados no lockfile, instalação por npm ci. Inventário revisado inclui dependências, configuração DEV candidata e ferramentas de preparação. O presente commit é documental/inventário; requer sua própria conferência CI antes de execução privada.

## Limites e gates

- O inventário é para revisão, não uma allowlist de implantação; módulos de escrita e simulação permanecem segregados.
- Confirmar ambiente DEV existente, sua finalidade, identidade e restrição de acesso por evidência administrativa privada. Não criar outro recurso por suposição. Não copiar a auditoria privada, identificadores de conta, credenciais, resultados de inspeção de segurança ou registros reais para este repositório público.
- Separar administração Cloudflare, política de acesso DEV, credencial de build e autorização Supabase. Verificar controles e procedimentos de recuperação antes de habilitar backend hospedado. Não revogar credenciais existentes antes de validar substituição.
- Manter PROD, tráfego, DNS, convites e usuários existentes inalterados; nenhuma promoção sem autorização específica.
- Preparação privada: verificar main institucional vigente e executar node tools/migration/prepare-private.cjs com o clone institucional completo, a partir do clone candidato atualizado. Apenas relatório resumido, nunca publicar o conteúdo do pacote. Status esperado PREPARATION_COMPLETE_NOT_DEPLOYABLE. 65 publicações (24/19/22), 56 PNG, 3 arquivos de migração + 3 de reversão, overlay de 20 arquivos.
- A composição administrativa atual é local-test, com contratos sintéticos e três endpoints de preparação. A configuração DEV estática não oferece backend. Não implantar esses artefatos diretamente: o contrato real, autorização, ambiente de execução, persistência e revisão humana ainda exigem integração controlada e homologação.
- Preparar transferência em branch institucional separada após revisão independente e aprovação do escopo. Testar alterações de esquema e UI no ambiente DEV restrito, sem uso de dados pessoais em CI. Validar build, autenticação, segregação de recursos, logs, restauração e ausência de efeitos em PROD antes de qualquer solicitação de promoção.

Não há autorização de merge, deploy, alteração DNS, mudança de conta, credencial ou Access neste checkpoint. Próxima ação operacional depende da conferência privada de segurança e preparação local, não de novas simulações.

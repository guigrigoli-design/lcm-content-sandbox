# 03G.7A — Auditoria consolidada e linha de base de integração institucional

Data: 2026-12-15. Escopo: evidências Git e CI, exclusivamente sandbox. Não constitui parecer de revisão independente, auditoria de configuração hospedada ou autorização de implantação.

## 1. Candidato e evidências

- Sandbox: PR 105 (rascunho, não mesclada), commit 523bcbab84c1bf8b51639f6b5eeba9f87faeb15f. CI 49555095516: quatro trabalhos concluídos com sucesso; 586/586 núcleo, 129/129 integração PostgreSQL, 5/5 HTTP. Os logs confirmam WORKER_PG_TRANSPORT_OK, WORKER_PG_WRITES_OK e PERSISTENT_HTTP_UI_OK.
- Site: main 1d04d278528f770bf098d28b4e778600e14f3c6b; PR 29, candidato 0b674180eadf2b8ccabd66192029bda567bc136a, não mesclada. Comparação com main: 11 commits e 27 arquivos (não confundir com comparação contra base imediata da PR). Wrangler institucional, blob 01d51acdded8aa8002c036720bc8e7da1683fc50, prevê distribuição estática em dist. Nenhuma integração do Worker administrativo foi feita.
- Sandbox em relação a main: 288 commits à frente; API retornou 300 arquivos, limite que impede inventário exaustivo. Em relação à âncora 03G.6A (45b9a6deedf916db0d73c4a8b68d98cba7753b83): 148 commits e 141 arquivos. Desde a auditoria 03G.6P (candidato 03G.6O): 88 commits e 60 arquivos. Não transportar a branch integralmente ao site. Planejar integração seletiva, dependências e lista de distribuição explícita.

A linha de base de 03G.7A fixa 26 artefatos críticos, 14 scripts SQL e cinco cópias de migrações institucionais por Git blob SHA-1. Os cinco arquivos originais em main do site foram comparados novamente e correspondem exatamente às fixtures. Isso não comprova equivalência do histórico ou esquema DEV. Os quatro testes de auditoria verificam integridade local, composição da suspensão, limites da fixture e ausência de aprovação institucional. A nova CI deve validar a linha de base. Mudanças posteriores em artefatos fixados exigem revisão explícita da linha de base e preservação desta evidência histórica (novo manifesto, não substituição silenciosa de hashes); os testes desta etapa são verificações da árvore candidata, não prova independente de toda a segurança.

## 2. Cobertura comprovada e limites

| Camada | Evidência | Limite |
|---|---|---|
| Identidade | Contrato de sessão/perfil, AAL2, idade, corte e ociosidade | Verificação criptográfica e fotografia real de Auth ainda não implementadas |
| Autorização | Escopo por comando e validações SQL de mandato/sessão/revisão | Grant sintético; competência humana do emissor e dos demais papéis não definida |
| Fila e conteúdo | Segregação autor/revisor, validação de formato e binding | Projeção de fila não é snapshot atômico de todos os checkpoints |
| Checkpoint | Reserva/claim duráveis, exclusividade por mandato e tentativa | Prova efêmera não reapresentada pelo adaptador confiável; não se afirma entrega exatamente uma vez |
| Decisão/recibo | Commit único e recuperação, concorrência em dois processos workerd | Perda de confirmação e rollback injetados na fixture; não são falha física de rede/datacenter |
| Transporte | Driver pg fixado, logins técnicos segregados, Hyperdrive local | TLS, cache desabilitado e pool gerenciado em ambiente hospedado não verificados |
| Interface | Chromium e continuidade após recarga, ausência de storage de credencial | Navegador usa armazenamento sintético; HTTP/PG e workerd/PG foram testados separadamente |
| Sessão | Saída local, recusa por expiração/mandato/AAL | Logout real, revogação distribuída e cutoff institucional pendentes |
| Suspensão | Ordem inversa de sete componentes, revogação de ACL e preservação das evidências | Não é migração/rollback homologado no ambiente DEV |

Os 14 scripts mantêm as três condições explícitas: lcm_local_increment, marcador rehearsal e trava transacional 306/614. A suspensão não restaura o assessor legado. Os arquivos de instalação não são migrações institucionais. Não remover os gates para efetuar implantação.

## 3. Portões de transição

| ID | Requisito | Situação | Incremento |
|---|---|---|---|
| G01 | JWT criptográfico, algoritmo, emissor, audiência, projeto e sessão | Pendente | 7B |
| G02 | Autoridade humana e grants autoritativos por competência | Pendente | 7C |
| G03 | Revogação institucional e continuidade de sessão | Pendente | 7D |
| G04 | Baseline DEV por metadados, histórico e configuração em leitura | Não verificado | 7E |
| G05 | TLS, cache, pool, Access e credenciais técnicas hospedadas | Não verificado | 7F |
| G06 | Integração seletiva e distribuição sem fixtures | Pendente | 7F |
| G07 | Migrações candidatas e autorização de suspensão/rollback | Pendente | 7F |
| G08 | Navegador–Worker–PostgreSQL na mesma cadeia e ensaios de falha | Parcial | 7G |
| G09 | Revisão independente da versão fixada | Pendente | 7G |
| G10 | Autorização expressa de implantação | Pendente | 7H |

G01–G03 podem avançar no sandbox sem aguardar aprovação de implantação. G02 requer decisão formal sobre quem exerce as competências ainda não definidas; até então, não as habilitar. G04 só deve iniciar com confirmação explícita do identificador DEV e autorização de leitura. Seguir roteiro 03G.6R: metadados/contagens estritamente necessários, sem extração de credenciais ou dados individuais. G05–G08 exigem definição de ambiente, plano de execução e autorização específica antes de qualquer escrita hospedada. G09 deve registrar parecer, candidato imutável e evidências examinadas; resultados de CI não substituem o segundo revisor.

## 4. Prioridade e estratégia de encerramento

Próximo incremento 03G.7B: implementar verificação criptográfica de JWT em modo local-test, com chaves e emissor sintéticos, allowlist de algoritmo, validação estrita de kid, iss, aud, exp, nbf/iat, sub e session_id; não confiar em user_metadata e não atribuir competência por claims editáveis. Testar assinatura, projeto/emissor incorretos, rotação e chaves inválidas, expiração e revalidação. Confirmar documentação vigente de Supabase Auth e Web Crypto antes de implementar; não utilizar chaves ou tokens institucionais. A política de algoritmo/chaves definitiva depende da auditoria do projeto DEV.

Evitar novos incrementos que apenas repitam o ensaio anterior. Consolidar os quatro trabalhos de identidade, autorização, sessões e auditoria em torno dos portões acima. Somente depois preparar a integração no site e protocolo de implantação. Preservar o bloqueio de convites, usuários, branches principais, DEV e PROD.

## 5. Estado

Candidato sandbox testado; auditoria documental de código e CI realizada; integração institucional não autorizada. Nenhum acesso ao banco institucional, alteração de configuração, merge, deploy ou recurso Hyperdrive hospedado foi realizado. Nenhum novo SQL ou código operacional foi alterado neste pacote. 

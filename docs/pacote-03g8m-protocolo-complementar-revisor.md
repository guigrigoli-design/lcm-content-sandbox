# 03G.8M — Protocolo complementar de revisão independente
Data UTC: 2026-12-15. Não é parecer do revisor nem autorização. O candidato original PR 118 (b9dbcbe10d38f9f93cae9580f27a8c4ae8094d5e) e o protocolo PR 119 (9179bf9801f49cbabe4262988ce4190e73260bf0) permanecem válidos como objeto histórico; não presumir conclusão. Novo candidato experimental PR 133: 616ad556a9383b04f5cc37c999f6a9f0928c931d; 37 commits, 73 arquivos adicionados desde o candidato original, 0 atrás; árvore integral verificada para esses 73 blobs. Inclui documentação intermediária 03G.7G.3/7H, não apenas 03G.8A–L. Site separado PR 29 0b674180eadf2b8ccabd66192029bda567bc136a, main 1d04d278528f770bf098d28b4e778600e14f3c6b; sem merge ou integração hospedada. O novo protocolo é posterior ao SHA que examina e não integra seu delta.
## Como revisar sem reiniciar o protocolo anterior
1. Concluir ou referenciar R01–R12 sobre os SHAs originais; preservar parecer e achados. Reabrir somente itens afetados por novo código ou evidência. Não presumir aprovação.
2. Conferir o SHA do novo candidato e a comparação completa: git diff --stat b9dbcbe10d38f9f93cae9580f27a8c4ae8094d5e 616ad556a9383b04f5cc37c999f6a9f0928c931d; git diff --name-status b9dbcbe10d38f9f93cae9580f27a8c4ae8094d5e 616ad556a9383b04f5cc37c999f6a9f0928c931d. Revisar os 73 arquivos e o efeito cumulativo sobre R01–R12. Na branch documental, executar node --test tests/review-candidate-manifest.test.cjs tests/review-supplement.test.cjs. O teste verifica custódia local, não autenticidade de logs ou conclusão independente.
3. Consultar os runs em docs/03g8m-review-supplement.json, validar SHA, job, conclusão e marcadores reais; reproduzir somente em ambientes descartáveis autorizados. Não somar suítes sobrepostas. Não usar pipeline PROD ou adaptar scripts de ensaio para DEV. Não criar credencial, convite ou grant real, não fazer merge/deploy.
4. Preencher R13–R22 e vincular conclusão ao candidato, protocolo e eventuais versões corretivas. Divergência material ou item obrigatório não verificado impede aceite. P01–P12 continuam pending e T01–T12 not-run hospedado.
## Roteiro complementar
- **R13 — Identidade e delta complementar:** Conferir 73 blobs, 37 commits, base original, site PR 29 e manifesto histórico. Examinar diff completo, inclusive workflows; não inferir revisão de arquivos fora do escopo. (P01, P06, P08).
- **R14 — Regressão pública real:** Verificar 79 ativos, 10 buckets, 65/43/2 registros, 45 VM e 42 Chromium, três idiomas e apenas dois arquivos alterados; hashes dos conjuntos; não declarar equivalência visual ou CDN. (P01, P06).
- **R15 — Inventário e empacotamento privados:** Conferir 19 módulos, 14 entradas npm, bundle Node e 3 ativos; verificar Workerd, JWT, Chromium/PG e limites da paridade. Hash Workerd executável ausente. (P01, P04, P05, P06).
- **R16 — Composição e isolamento:** Verificar digest de composição, ausência de fallback, 79 GET/HEAD, rejeição de credenciais e origens cruzadas; preservar pipeline PROD sem executá-lo. Fronteira local não é Worker hospedável. (P01, P06).
- **R17 — Segurança da cadeia de dependências:** Conferir três SBOMs e 266 entradas, lock SHA-256, auditorias npm e riscos S01–S06; confirmar adoção operacional pendente, recursos CDN e licenças não integralmente auditados. (P01, P06, P08).
- **R18 — Migração e preservação de histórico:** Conferir cinco migrações históricas, 21 fingerprints históricos, oito pares de scripts e 29 pins; impedir reaplicação ou adaptação de SQL descartável para DEV. (P02, P07).
- **R19 — Suspensão e recuperação:** Conferir oito limites de rollback, commit conjunto e 123 testes. Examinar falha inicial de paridade e resultado do novo comparador; sem marcador de êxito e revisão do diagnóstico, recuperação permanece pendente. Ensaio mesmo cluster não cobre globals/PITR/DEV. (P07, P08).
- **R20 — Governança e provedores hospedados:** Registrar E03/E12 parciais, E07–E11 pendentes, designações, Auth/Access/Hyperdrive, aviso de senhas e bloqueio de convites; não promover evidência sintética a institucional. (P02, P03, P04, P05).
- **R21 — Mudança e contingência:** Revisar pré-condições, drenagem, resultado incerto, RPO/RTO, janela, backup, escopo e autorização específica ainda ausente; P10–P12 posteriores. (P07, P08, P09, P10, P11, P12).
- **R22 — Conclusão complementar:** Emitir parecer próprio associado aos SHAs exatos e à conclusão R01–R12, com achados, gravidade e justificativas. Nenhuma aprovação de release ou ambiente hospedado decorre do parecer de sandbox. (P01, P08).
## Registro da recuperação
Run 49638893738 falhou na comparação pós-restauração, apesar de 123/123 testes e suspensão aprovada. Commit 616ad556a9383b04f5cc37c999f6a9f0928c931d canonicaliza ACL (grantor, grantee, privilege, grant option), sem eliminar comparação de dados/owners/RLS/definições; hipótese de representação textual deve ser confirmada. Run 49644567956: estado observado completed, conclusão failure, marcador não observado na captura. Revisor deve consultar resultado atualizado. Nenhuma aprovação de recuperação ou de release decorre automaticamente deste protocolo.
## Formulário (preenchimento exclusivo do revisor)
Revisor/identificação funcional em canal autorizado: ______
Data UTC: ______
SHA original: b9dbcbe10d38f9f93cae9580f27a8c4ae8094d5e
SHA complementar: 616ad556a9383b04f5cc37c999f6a9f0928c931d
SHA site: 0b674180eadf2b8ccabd66192029bda567bc136a
SHA/versão do protocolo consultado: ______
Parecer R01–R12 associado: ______
R13: [CONFORME / DIVERGENTE / NÃO VERIFICADO / NÃO APLICÁVEL] Evidência: ______ Achado/justificativa: ______

R14: [CONFORME / DIVERGENTE / NÃO VERIFICADO / NÃO APLICÁVEL] Evidência: ______ Achado/justificativa: ______

R15: [CONFORME / DIVERGENTE / NÃO VERIFICADO / NÃO APLICÁVEL] Evidência: ______ Achado/justificativa: ______

R16: [CONFORME / DIVERGENTE / NÃO VERIFICADO / NÃO APLICÁVEL] Evidência: ______ Achado/justificativa: ______

R17: [CONFORME / DIVERGENTE / NÃO VERIFICADO / NÃO APLICÁVEL] Evidência: ______ Achado/justificativa: ______

R18: [CONFORME / DIVERGENTE / NÃO VERIFICADO / NÃO APLICÁVEL] Evidência: ______ Achado/justificativa: ______

R19: [CONFORME / DIVERGENTE / NÃO VERIFICADO / NÃO APLICÁVEL] Evidência: ______ Achado/justificativa: ______

R20: [CONFORME / DIVERGENTE / NÃO VERIFICADO / NÃO APLICÁVEL] Evidência: ______ Achado/justificativa: ______

R21: [CONFORME / DIVERGENTE / NÃO VERIFICADO / NÃO APLICÁVEL] Evidência: ______ Achado/justificativa: ______

R22: [CONFORME / DIVERGENTE / NÃO VERIFICADO / NÃO APLICÁVEL] Evidência: ______ Achado/justificativa: ______
Achados: ID, gravidade, componente, evidência, impacto, tratamento e responsável proposto: ______
Conclusão sandbox: [APROVADO / APROVADO COM RESSALVAS NÃO IMPEDITIVAS / NÃO APROVADO / INCONCLUSIVO] ______
Declaração de independência e confirmação em canal autorizado: ______
Não preencher dados pessoais desnecessários em Git. Não há designação ou aprovação em nome do revisor. Qualquer alteração material exige nova manifestação. H3 e H4 bloqueados; PROD e escrita editorial excluídos. 

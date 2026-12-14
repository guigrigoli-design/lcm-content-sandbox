# 03G.5X — Recuperação assistida de rascunhos

Base da PR nº 77 em `a115c9c45f95acf92ce00a4ee13b814209016757`. Resguardo em `backup/2026-12-14-03g5x-draft-recovery` e desenvolvimento em `dev/03g5x-draft-recovery`.

## Como recuperar uma alteração

1. Em **Minhas propostas**, localize uma ficha de iniciação científica ou um catálogo de pesquisadores com o aviso **Base desatualizada**. Use **Consultar versão anterior** para conferir a versão completa.
2. Selecione **Comparar e recuperar**. A central mostra o valor na base de origem, a mudança proposta pelo autor e o valor vigente. Apenas campos alterados pelo autor entram na comparação. As versões em português, inglês e espanhol são independentes.
3. Marque cada alteração desejada. A seleção inicial está vazia. Quando um campo também mudou na base vigente, decida expressamente entre os dois valores. A central exige pelo menos uma alteração selecionada e uma decisão para cada conflito.
4. Confirme **Criar novo rascunho**. Confira o resultado na versão 1 da nova proposta. O envio exige uma ação separada e passa por nova revisão. O rascunho anterior permanece consultável.

## Critérios

| Situação | Tratamento |
|---|---|
| Valor de origem ainda vigente | O autor pode copiar o campo ou mantê-lo como está |
| Campo modificado nas duas versões | O autor escolhe o valor a manter |
| Valor proposto já vigente | Nenhuma reaplicação |
| Registro incluído pelo autor | Seleção da ficha completa, com nova validação |
| Identificador alterado ou ambíguo, registro ausente, duplicidade ou mudança de vínculo | Reaproveitamento bloqueado para o registro |
| Fotografia sem autorização | Bloqueio do campo ou da inclusão correspondente |

O número do Lattes identifica pessoas. O endereço sem fragmento identifica documentos. A posição no catálogo vigente pode mudar. Alterações de identidade exigem conferência manual. A recuperação de um rascunho de aluno não copia dados para a ficha de pesquisador que passou a existir após a migração.

O autor pode recuperar a versão mais recente e ativa de um rascunho, de uma proposta pendente ou de uma correção devolvida que ficou desatualizada. Aprovados, rejeitados e registros arquivados ficam fora do fluxo. A central relê a origem e confere a revisão, a situação da proposta e as escolhas antes de salvar. O navegador envia as escolhas, sem fornecer o conteúdo a gravar. As verificações normais do editor continuam aplicáveis, inclusive as de formato, imagens e duplicidade. A decisão anterior não acompanha o novo rascunho.

## Verificação e limites

A comparação fica em `tools/admin-center/draft-recovery-local.cjs`. A central e o editor projetado controlam o acesso, a confirmação e a gravação. Os testes específicos estão em `tests/draft-recovery.test.cjs`, `tests/projected-editor.test.cjs` e `tests/browser/projected-editor-flow.cjs`.

A cópia local passou nos 193 casos de `node --require ./tests/no-network.cjs --test tests/*.test.cjs`, incluindo 16 novos casos. O [primeiro ensaio no Chromium com PostgreSQL descartável](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49214304452) conferiu a seleção de uma única tradução, o bloqueio do aluno migrado e a aprovação independente. A revisão final amplia a conferência para pesquisadores, preservação de domínios e devolução para ajustes. A comparação foi exercitada em seis larguras de tela. O conflito entre dois valores divergentes foi exercitado nos testes de lógica.

A recuperação alcança versões salvas e disponíveis na fila de até 100 submissões. Texto ainda aberto e não salvo continua sujeito à cópia manual. As duas versões têm identificadores independentes. O ensaio não cria uma relação permanente de origem entre elas, nem sincronização entre instalações. O processo usa dados fictícios e permanece restrito ao ambiente local.

Para desfazer antes da integração, encerre o ensaio e descarte apenas os bancos temporários. Retorne à base da PR nº 77. Após eventual integração, use uma PR de reversão. Não houve implantação nem alteração em bancos hospedados.

# 03G.8O.9 — Repetibilidade controlada de renderização

**NO_GO. Apenas sandbox.** Nenhum arquivo do portal, configuração hospedada ou critério anterior é modificado.

## Evidência anterior

03G.8O.8: 707/707 testes, quatro jobs do núcleo concluídos com sucesso; 168/168 DOM, 36/36 geometria, 33/36 PNG, nenhum transbordamento novo. Referência variou em 1920×1080, candidato variou nas duas dimensões. Região sob botão de navegação; metadados computados iguais. Não há causa comprovada.

## Ensaio

Mesmas duas dimensões, com navegação e contexto de captura equivalentes ao ensaio anterior, duas ordens (referência/candidato, candidato/referência) em novos contextos, quatro capturas predeterminadas de en/publications por contexto após decodificação e fontes prontas. A coleta não seleciona o primeiro par coincidente, nem descarta amostras. Mantém máscara exclusiva de iframe, caret oculto, animações desabilitadas e tolerância zero. Os outros pontos de navegação conservam o procedimento histórico; o veredito deste experimento é focal. Não modifica CSS ou conteúdo do site.

- 8 contextos, 32 PNG.
- 24 comparações adjacentes na mesma página.
- 16 comparações de amostras correspondentes entre contextos da mesma distribuição.
- 16 comparações de amostras correspondentes entre distribuições diferentes.
- 168 pares de DOM, 36 geométricos, nenhum novo transbordamento admitido.

Todas as diferenças de hash são registradas; se houver diferença, registrar a área RGBA e delta. A coleta de fontes efetivamente utilizadas no botão através do CDP é observacional; indisponibilidade é explícita e não impede o diagnóstico. O CDP é ativado depois da série de capturas para não interferir na captura. O resultado não é uma auditoria de todas as fontes. Se qualquer hash divergir, falha estrita; mesmo se todos coincidirem, não reverte a falha histórica nem aprova a versão 95. Não é um teste de processos Chromium independentes: usa contextos novos num único processo de navegador.

## Limites

O ambiente é uma reprodução local com recursos fixados, não uma página hospedada. Nenhuma tolerância, substituição de fontes ou mudança em argumentos de rasterização é autorizada. A coleta não resolve os direitos dos ativos, a seleção 79/95, P01–P12 ou o parecer independente. O suplemento 03G.8Q deve incluir o delta pós-revisão e resultados observados.

# Pacote 03G.8O.8 — Localização da divergência visual

**NO_GO. Experimental, somente sandbox.** Mantém todos os arquivos dos pacotes anteriores, critério de hash PNG exato, tolerância zero, máscara exclusivamente de iframe e distribuições 79/95 não selecionadas.

## Evidência histórica

PR 144, execução 49696438769/job 153082754551: 336/336 DOM, 72/72 geometria, 69/72 capturas, sem novos transbordamentos. Três divergências de dois pixels, apenas en/publications: 1280×900 (525,98) em ambas as ordens, 1920×1080 (845,98) na ordem candidato primeiro. A região é 1×2. Referência constante em 1280 nas duas ordens; candidato variou. Isso não identifica a causa.

## Ensaio focal

Duas ordens, duas dimensões históricas, três idiomas, 168 pares DOM, 36 geométricos e 36 PNG. Registra elementos sob as duas coordenadas, estilos computados, caixas fracionárias, fontes, foco, hover e animações depois da captura estabilizada; compara também hashes do mesmo lado nas duas ordens. A associação com elemento DOM não demonstra mecanismo de rasterização. Nenhum estilo do portal é modificado. Repetição focal não substitui cobertura integral das quatro dimensões e não encerra a falha histórica.

O workflow adquire as revisões públicas e dependências fixadas, verifica as mídias e executa o navegador em namespace de rede isolado, tal como 03G.8O.7. Não acessa provedores hospedados nem usa credenciais. Não distribui os ativos.

## Preparação do suplemento 03G.8Q

O arquivo 03g8q-preliminary-review-delta.json fixa a revisão histórica de 13 commits e 63 blobs desde a revisão-base R13–R22 até 03G.8O.7; não inclui este pacote ou alterações posteriores. Propõe R23–R28, sujeitos à validação do revisor. O suplemento final deverá incluir o delta completo e evidências exatas das execuções posteriores. P01–P12 continuam pendentes; nenhum critério do revisor é dado como cumprido. Não há autorização de mudança, release hash, aprovação de licença ou aprovação visual.

## Resultado

A execução deve publicar VISUAL_LOCALIZATION_POINT e VISUAL_LOCALIZATION_VERDICT, inclusive antes do bloqueio se houver diferença. Resultados efetivos serão registrados na PR; este plano não afirma êxito.

# 03F — verificação local consolidada

Base integrada: 386fc0891a42453af5aa19c21407d71b8df210e2 (PR #48). Executar apenas em clone institucional local separado, sem credenciais de escrita. Nenhum dado real no repositório sandbox, CI ou logs públicos.

`node tools/migration/verify-local.cjs "C:\\caminho\\lcm-eceme"`

A rotina invoca o preflight original sobre a revisão fixada, confirma hash Git e estrutura/CRC dos 56 PNG, e compara integralmente os metadados de cada publicação após a migração em memória. Não decodifica pixels nem valida visualmente imagens. Saída somente agregados e hashes já utilizados pelo preflight. Falha implica código de saída 1; não autoriza implantação. CI executa apenas testes sintéticos. Homologação real requer execução local e revisão humana do relatório.

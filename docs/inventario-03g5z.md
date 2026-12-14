# 03G.5Z — Mapa de dependências da central

Levantamento de 14/12/2026, antes da abertura desta PR. O GitHub listou 76 PRs abertas no repositório de ensaio e sete no site. As duas tabelas destacam os percursos de consolidação. As referências restantes estão classificadas ao final. Os números de PR pertencem ao respectivo repositório.

A coluna Δ indica commits exclusivos da ponta em relação à base da linha. Comparei cada par de revisões e conferi que a base corresponde à ponta anterior ou à respectiva main. Todas as linhas das tabelas estavam em rascunho, sem atraso em relação à base indicada. A coluna CI aponta para uma execução de push por SHA na suíte isolada do sandbox ou na suíte de qualidade do site. Os roteiros mudaram ao longo do desenvolvimento. Uma aprovação antiga não atesta compatibilidade entre repositórios.

## lcm-content-sandbox

Base [main em fe1188dea4](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/fe1188dea41866db08af7be0b0d0e63a57c7a0de).

| PR | Pacote | Base | Ponta | Δ | CI |
|---|---|---|---|---:|---|
| [49](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/49) | 03F | main | [25c14101c2](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/25c14101c2e41a4883144cf6352dda809cf85e97) | 73 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/48908049444) |
| [50](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/50) | 03F.9 | #49 | [e81b171fce](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/e81b171fcec56536efba5aae864f3094adff4671) | 14 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/48927444262) |
| [51](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/51) | 03F.11 | #50 | [be13f42239](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/be13f42239374a1a5e6a255f50eee2578f4db088) | 1 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/48927587725) |
| [52](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/52) | 03G.1 | #51 | [d3dd5f0c73](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/d3dd5f0c73301ca7672ae4bc93d854a1e1cc37a8) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49045480074) |
| [53](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/53) | 03G.2 | #52 | [eeba53cb0a](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/eeba53cb0aa78094f4b207b30d9c5e19daf540b0) | 1 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49045613348) |
| [54](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/54) | 03G.3 | #53 | [7f5ac94cd5](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/7f5ac94cd56f9f5d3d55d855da26cd78fd266081) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49045976231) |
| [55](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/55) | 03G.4A | #54 | [016aeb2ad0](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/016aeb2ad0b1eab0389ef60f5586c44da4934712) | 1 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49051809786) |
| [56](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/56) | 03G.4B | #55 | [07a56c24f6](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/07a56c24f615a9384b7e2c1d8222a2c3a1190f9d) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49052075723) |
| [57](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/57) | 03G.4C | #56 | [9ae1300e4c](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/9ae1300e4cb311bdb0f5aa5b364b29169e382cc3) | 1 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49052381284) |
| [58](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/58) | 03G.4D.1 | #57 | [045241dd97](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/045241dd97185df097351907f1b3128a14a39707) | 1 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49052727331) |
| [59](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/59) | 03G.4D.2A | #58 | [7ff703511f](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/7ff703511f87290db8a818b2eaf182b26c400dae) | 1 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49052979611) |
| [60](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/60) | 03G.4D.2B | #59 | [8be6b93125](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/8be6b93125e6aa36321c625f317b7ce0ad962780) | 1 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49053237122) |
| [61](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/61) | 03G.5A | #60 | [3f2726e9b5](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/3f2726e9b54698bf5a4e281c09edaac80ea4b6be) | 1 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49055363748) |
| [62](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/62) | 03G.5B | #61 | [62a7df97f5](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/62a7df97f5da918cfa35230a6e308988db5b9962) | 1 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49055597548) |
| [63](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/63) | 03G.5C | #62 | [5b9104c4fd](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/5b9104c4fda24b8f587d1ce92f81f8acc61d1324) | 1 | [Falhou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49063429544) |
| [64](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/64) | 03G.5J | #63 | [ec39b13227](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/ec39b13227046729ed0b34fa44e40f12a3110bc7) | 3 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49064175107) |
| [65](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/65) | 03G.5K | #64 | [b3670367a4](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/b3670367a4020b99773af5622d004ac8e73403c3) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49064714373) |
| [66](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/66) | 03G.5L | #65 | [9edb408b63](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/9edb408b639c132d510fedd1a356ac63d815a953) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49065445225) |
| [67](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/67) | 03G.5M | #66 | [5b1c8a1a14](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/5b1c8a1a1491549b7e36071a888f3b6f7dbd60d0) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49131458628) |
| [68](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/68) | 03G.5N | #67 | [87dd715d40](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/87dd715d4018343a1fa5b5fe29803112fd6aa198) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49132081332) |
| [69](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/69) | 03G.5O | #68 | [80a02f72ef](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/80a02f72ef6ffd28f2ed7072dbccaf1299eaf398) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49134864490) |
| [70](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/70) | 03G.5P | #69 | [ef0493128e](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/ef0493128e27c8b5895b1b4ff1757041a43887b3) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49136631656) |
| [71](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/71) | 03G.5Q | #70 | [75257d61bd](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/75257d61bdc4a94ed21706e5ee2bafc5e9f1d987) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49138425286) |
| [72](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/72) | 03G.5R | #71 | [7bcb36eb8d](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/7bcb36eb8d1b6b338a18beec5a4e2a6bc6569320) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49139373308) |
| [73](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/73) | 03G.5S | #72 | [345b924c75](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/345b924c75eb35dc05e727154e08fe5a87477b18) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49142084368) |
| [74](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/74) | 03G.5T | #73 | [72e0369eca](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/72e0369eca7afaa5e61d934229b0be2819cdb8a0) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49142902028) |
| [75](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/75) | 03G.5U | #74 | [3c711bb90e](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/3c711bb90e01519253cdf0278d8af9b2955d8428) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49148351959) |
| [76](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/76) | 03G.5V | #75 | [05a16a34c6](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/05a16a34c6e23d43d29278b360fabdff1ac6d4e4) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49210398717) |
| [77](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/77) | 03G.5W | #76 | [a115c9c45f](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/a115c9c45f95acf92ce00a4ee13b814209016757) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49214035695) |
| [78](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/78) | 03G.5X | #77 | [04bf7a5acf](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/04bf7a5acfc2a981f79c4b8c2c78b9ab5afd39e3) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49215244123) |
| [79](https://github.com/guigrigoli-design/lcm-content-sandbox/pull/79) | 03G.5Y | #78 | [30cbba0492](https://github.com/guigrigoli-design/lcm-content-sandbox/commit/30cbba0492be7d142feee732d1d2a9b42b50e890) | 2 | [Passou](https://github.com/guigrigoli-design/lcm-content-sandbox/actions/runs/49217209029) |

A ponta da PR nº 79 acumula 136 commits além da main. A nº 63 falhou na operação de autor e revisor em PostgreSQL descartável. A nº 64 corrigiu o encaminhamento das rotas no ensaio. A nº 63 permanece com falha no próprio SHA. Revisar o par em conjunto e manter a correção no candidato consolidado.

## lcm-eceme

Base [main em 1d04d27852](https://github.com/guigrigoli-design/lcm-eceme/commit/1d04d278528f770bf098d28b4e778600e14f3c6b).

| PR | Pacote | Base | Ponta | Δ | CI |
|---|---|---|---|---:|---|
| [23](https://github.com/guigrigoli-design/lcm-eceme/pull/23) | 03G.5D | main | [86d362e51a](https://github.com/guigrigoli-design/lcm-eceme/commit/86d362e51a430be975074c0c362707359139d142) | 4 | [Passou](https://github.com/guigrigoli-design/lcm-eceme/actions/runs/49058840219) |
| [24](https://github.com/guigrigoli-design/lcm-eceme/pull/24) | 03G.5E | #23 | [f6d2409144](https://github.com/guigrigoli-design/lcm-eceme/commit/f6d24091447af70c38c071a19f5cdad543467710) | 1 | [Passou](https://github.com/guigrigoli-design/lcm-eceme/actions/runs/49059573883) |
| [25](https://github.com/guigrigoli-design/lcm-eceme/pull/25) | 03G.5F | #24 | [90fcaef59b](https://github.com/guigrigoli-design/lcm-eceme/commit/90fcaef59b1b842485434c13f60a36e56f51c5b2) | 1 | [Passou](https://github.com/guigrigoli-design/lcm-eceme/actions/runs/49060421876) |
| [26](https://github.com/guigrigoli-design/lcm-eceme/pull/26) | 03G.5G | #25 | [0565954413](https://github.com/guigrigoli-design/lcm-eceme/commit/056595441348088aa092030a816546ad1369b610) | 1 | [Passou](https://github.com/guigrigoli-design/lcm-eceme/actions/runs/49061792612) |
| [27](https://github.com/guigrigoli-design/lcm-eceme/pull/27) | 03G.5H | #26 | [a181513fd7](https://github.com/guigrigoli-design/lcm-eceme/commit/a181513fd7738e211bff3fae743add1a51d0d94d) | 1 | [Passou](https://github.com/guigrigoli-design/lcm-eceme/actions/runs/49062214878) |
| [28](https://github.com/guigrigoli-design/lcm-eceme/pull/28) | 03G.5I | #27 | [f30b763c30](https://github.com/guigrigoli-design/lcm-eceme/commit/f30b763c30b763875b4aec4c3f1144e9efc113e9) | 1 | [Passou](https://github.com/guigrigoli-design/lcm-eceme/actions/runs/49062403382) |

A ponta da PR nº 28 acumula 9 commits além da main. Os resultados correspondem à suíte de qualidade do site. A simulação editorial do sandbox exige a verificação separada das interfaces descritas no [relatório](pacote-03g5z-auditoria.md).

## Outras referências abertas

| Repositório | PRs | Evidência e tratamento |
|---|---|---|
| Sandbox | 3 e 4 | Controles negativos divergentes. Manter fora da integração funcional. |
| Sandbox | 6 e 7 | Os 18 caminhos próprios dessas ferramentas e protocolos locais não constam na nº 79. Manter o procedimento do revisor independente em separado. |
| Sandbox | 8 a 10 | As pontas divergem. Dos 24 caminhos examinados, oito têm o mesmo objeto Git e 16 foram modificados na nº 79. Evitar reaplicação em bloco. |
| Sandbox | 11 a 48 | As 38 pontas são ancestrais da nº 79. A nº 49 consolida a linha anterior. A ancestralidade não garante que todo efeito anterior tenha sido conservado. |
| Site | 3 | Histórico divergente de autenticação, com 25 commits exclusivos e 92 exclusivos da main atual. Fora do ciclo editorial aqui avaliado. |

Para repetir a conferência, obter as referências das PRs abertas, comparar os SHAs de base e ponta de cada linha e refazer a comparação com a main correspondente. Para as PRs antigas, comparar a ponta de cada uma com a nº 79 e conferir os objetos Git dos caminhos divergentes na revisão de destino. Se uma referência mudar, atualizar o levantamento antes de decidir sobre integração. Nenhuma dessas PRs foi encerrada ou mesclada nesta auditoria.

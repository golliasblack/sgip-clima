# O que o histórico brasileiro mostra
Estudo de dezembro de 2026. São coincidências no tempo e no espaço, não laudos de causa.

## O que foi usado
| Dado | Período | Fonte |
|---|---|---|
| Interrupções uma a uma, com causa, nível de tensão e clientes | 2017 a 2026 | ANEEL |
| Perturbações com corte de carga | 2007 a 2026 | ONS |
| Disponibilidade horária das usinas | 2015 a 2026 | ONS |
| Focos de queimada | satélite de referência desde 2003; todos os satélites de 2017 a 2026 | INPE |
| Estações automáticas, hora a hora | 2000 a 2025 | INMET, na compilação [METBRA25Y](https://zenodo.org/records/19964979) (CC BY 4.0) |
| Chuva e temperatura diárias | chuva desde 1901, temperatura desde 1944 | GHCN-Daily, NOAA |
| Previsão do tempo arquivada | 22 meses entre março de 2024 e outubro de 2026 | Open-Meteo |

Registros de falta com data e hora só existem dos anos 2000 em diante. O clima mais antigo serve para extremos, não para treinar.

## Correlações
Razão entre o observado e o esperado para o mesmo lugar em outra data comparável.

| Situação | Efeito |
|---|---|
| Rajada de 50 km/h ou mais em mais de 40% das estações do estado | 7,0 vezes mais perturbações (31 casos) |
| Idem, em 20% a 40% das estações | 3,1 vezes |
| Chuva de 10 mm/h ou mais em mais de 10% das estações | 2,5 vezes |
| 37 °C ou mais, sem vento nem chuva forte | 2,0 vezes, já descontados estado, ano, mês e hora (28 casos) |
| 1 a 2 focos a menos de 2 km das linhas | sem aumento (0,9 vez) |
| 40 ou mais detecções por hora a menos de 2 km das linhas | 3,4 vezes mais desligamentos em alta tensão (poucos casos) |
| Térmica perde 300 MW ou mais | 13 vezes mais perturbações na hora ou na anterior; nenhum efeito na seguinte |
| Hidrelétrica perde 300 MW ou mais | 5,8 vezes, idem |
| Duas ou mais usinas do estado caem juntas | 20 vezes, idem |
| Nuclear | poucos casos para concluir |

A queda de usina e a perturbação aparecem juntas. Os dados horários não dizem qual veio primeiro, então ela serve de alarme e não de previsão.

## Faltas de média tensão, 2018 a 2026 (100 clientes ou mais)
48% têm causa externa conhecida: vento, árvore, raio, animal, batida, terceiros ou fogo. 17% são falha de equipamento e 21% não têm causa identificada. O modelo conta como curto-circuito os dois primeiros grupos, 65%.

## O que não ajudou
- Repetir o padrão de mês e hora de 2018 a 2025 como atributo.
- Contar focos de queimada no modelo de média tensão.
- Trovoada prevista nas linhas de alta tensão: chuva e instabilidade já trazem a informação.
- Previsão de desligamento em alta tensão: os pesos medidos explicam só cerca de 1% da variação por hora. O risco por linha continua sendo uma ordem de grandeza.

## Limites
- A ANEEL registra interrupções, não afundamentos. Faltas que o religamento limpa em segundos ficam de fora, então a contagem de oscilações é provavelmente baixa.
- Os testes usam previsão de curtíssimo prazo arquivada. Com 24 a 48 horas de antecedência o acerto é menor.
- O teste de 2025 usou só dados anteriores a novembro de 2025. O modelo publicado foi treinado com tudo.

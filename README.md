# SGIP Clima

**Saiba antes quando a energia pode faltar ou oscilar na sua cidade.**

O SGIP Clima cruza tempo, raios, rede elétrica e faltas de energia em andamento para estimar o risco de cada município do Brasil, hora a hora, nas próximas 48 horas.

### [Abrir o SGIP Clima](https://golliasblack.github.io/sgip-clima/)

É grátis e não pede cadastro. Escolha a cidade e use. Nome, cidade e linhas próprias ficam só no seu aparelho.

## O que você encontra
- **Risco de faltar energia** a cada hora, com a comparação entre o previsto e o que aconteceu.
- **Risco de oscilação de tensão**, inclusive a forte, que desliga máquinas.
- **Clientes sem luz agora**, por cidade, nas distribuidoras que publicam o dado: Enel, CPFL, RGE, Copel e Cemig.
- **A rede no mapa**, de 800 kV a 13,8 kV, com subestações e alimentadores de 104 distribuidoras.
- **Relatos de oscilação de tensão:** quem sentiu a luz piscar avisa em dois toques, e o SGIP cruza com raios, vento, faltas e consumo da mesma hora.
- **Usinas**, com potência, disponibilidade e geração, e o consumo de cada região ao vivo.
- **Raios, alertas da Defesa Civil, queimadas, rios e câmeras públicas.**

## De onde vêm os dados
| Assunto | Fonte |
|---|---|
| Faltas de energia, histórico | ANEEL |
| Faltas de energia, agora | Enel, CPFL, RGE, Copel, Cemig |
| Linhas, subestações, geração e consumo | ONS |
| Rede de 13,8 a 138 kV e usinas | ANEEL (BDGD e SIGA), OpenStreetMap |
| Previsão do tempo e medições | Open-Meteo, aeroportos (METAR) |
| Raios | Satélite GOES-19, NOAA |
| Alertas, queimadas e rios | Defesa Civil, INPE, Serviço Geológico do Brasil |

**Limites:** é uma estimativa, não um aviso oficial. Não prevê defeito em transformador, poda ou manobra na sua rua. Em emergência, siga a Defesa Civil e a sua distribuidora.

**Black and White**, Technology Ahead of Time. Todo o sistema roda no GitHub: o Pages serve o site, e o Actions coleta os dados e envia os alertas.

---

# Para quem administra

## Ligar os alertas no Telegram
1. No Telegram, abra o **@BotFather**, envie `/newbot` e escolha um nome. Ele devolve um token.
2. Salve o token como segredo `TELEGRAM_BOT_TOKEN` em [Settings > Secrets > Actions](https://github.com/golliasblack/sgip-clima/settings/secrets/actions/new). Não cole o token em nenhum outro lugar.
3. Na próxima coleta completa, em até 1 hora, o botão **Receber no Telegram** aparece na aba Perfil para todo mundo.

O Telegram não deixa um bot escrever para um número de telefone. Cada pessoa toca no botão e em **Iniciar**; para sair, envia `/parar`. A lista de inscritos (código do chat, cidade e nível) fica criptografada com uma chave derivada do token. O robô lê as mensagens a cada 15 minutos, mas o GitHub pode atrasar.

## Área do administrador (opcional)
Serve para linhas, falhas e câmeras privadas. Fica em **Perfil > Área do administrador**.
1. Crie um [token do GitHub](https://github.com/settings/personal-access-tokens/new): *Only select repositories* > `sgip-clima`, permissão **Contents: Read and write**.
2. Entre, abra **Segurança**, copie a chave do robô e salve como segredo `COFRE_CHAVE`. Sem ela o robô não calcula as linhas privadas.

## Alertas
Outros canais, só para as linhas privadas:

| Canal | Segredos |
|---|---|
| Celular (ntfy) | `NTFY_TOPICO`: um nome longo e difícil de adivinhar |
| Telegram do administrador | `TELEGRAM_CHAT_ID` (ex.: `@seucanal`) |
| WhatsApp | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_PARA` e `WHATSAPP_MODELO`. Precisa de conta WhatsApp Business e modelo aprovado |
| GitHub | Variável (não segredo) `AVISAR_ISSUE` = `true` |

## Telas
- **Cidade:** risco hora a hora, faltas medidas nas últimas 24 h, linhas e usinas por perto.
- **Agora:** faltas, alertas, raios, rios e usinas com restrição.
- **Usinas:** cadastro da ANEEL a partir de 1 MW, com disponibilidade e geração horária do ONS.
- **Malha:** rede do ONS por tensão ou por risco, e rede regional de 69 a 220 kV do OpenStreetMap.

A rede das distribuidoras (13,8 a 138 kV) fica no ramo `mt`, em blocos de 0,25 grau, a partir da BDGD da ANEEL. Ela muda uma vez por ano: para atualizar, abra **Actions > Rede de distribuicao (manual) > Run workflow**. O mesmo fluxo gera o ramo `eletrica`; o `municipios.json` recalculado sai nesse ramo, para copiar ao principal.

As posições erradas do cadastro de usinas foram corrigidas por `pesquisa/localizar_usinas.py`. O ponto original fica em `orig`, dentro de `usinas.json`. Para apontar outra, use **Informar posição certa** na tela da usina.

## Relatos de oscilação
Chegam pelo robô do Telegram e são lidos a cada ciclo. `relatos.js` cruza cada um com os sinais da mesma hora; `robo/relatos.mjs` junta por cidade e aprende.
- O primeiro relato de cada pessoa só inicia o acompanhamento. Os seguintes são comparados com o número esperado no período.
- Uma cidade se ajusta a partir de 3 pessoas. O país, a partir de 30 oscilações e 10 pessoas.
- `relatos.json` publica só cidade, meia hora e contagem. O número da conta fica cifrado em `inscritos.json`.

`usinas.json` e `regional.json` são retratos de dezembro de 2026 e não se atualizam sozinhos. Créditos e licenças em `NOTICE`.

## Câmeras
A lista pública fica em `cameras.json`. Com uma chave grátis da Windy Webcams no segredo `WINDY_KEY`, o robô acrescenta as câmeras do Brasil que ela tem.

## Segurança
- Linhas, falhas e câmeras do administrador ficam criptografados (AES-256-GCM) em `dados/`. As senhas não são guardadas em lugar nenhum: elas abrem uma chave protegida por PBKDF2 com 600 mil rodadas.
- O arquivo criptografado é público, então a proteção depende da força das senhas.
- Não há recuperação de senha. Se o master perder a dele, os dados privados se perdem.
- Não cadastre dados da empresa sem autorização.

## Atualização a cada 5 minutos
O cron do GitHub atrasa ou pula execuções.Cada execução (cerca de 1 minuto) agenda a próxima, que espera sem ocupar máquina. Há uma trava: sem o tempo de espera configurado, o ciclo não se repete. Depois de criar, rode uma vez em *Actions > Coletar dados e avisar > Run workflow*.

## Como a falta de energia é prevista
1. **Média do município.** Interrupções registradas na ANEEL de novembro de 2025 a outubro de 2026 (`municipios.json`).
2. **Clima.** Árvores de decisão (LightGBM, `modelo.json`) com rajada, chuva acumulada, CAPE, índice de levantamento, trovoada, calor, umidade, pressão, solo, hora e uma curva de fragilidade mecânica de poste, cabo e árvore. Treino: 60 células de 1 grau, 437 mil horas de 2026.
3. **Raios.** O sensor GLM do GOES-19 substitui a trovoada prevista na hora atual.
4. **Medição ao vivo.** Clientes sem luz de Enel, CPFL, RGE, Cemig e Copel corrigem as próximas horas. O peso cai com o horizonte. Cada empresa tem um fator de calibração.

| Teste em setembro e outubro de 2026 | Variação explicada |
|---|---|
| Modelo anterior | 2,9% |
| Poisson linear com física | 15,6% |
| Reservatório quântico simulado, 8 qubits | 14,8% (versão clássica do mesmo tamanho: 16,0%) |
| Rede neural | 25,3% |
| LightGBM, só clima | 27,6% |
| LightGBM + medição, 6 h antes | 43% |
| LightGBM + medição, 1 h antes | 85% |

Em julho e agosto, com poucas tempestades, só o clima explicou cerca de 9%. O teste usou previsões de curtíssimo prazo arquivadas; 24 a 48 horas antes, o acerto real será menor. O placar ao vivo por horizonte fica em *Fontes e limites*.

**Oscilação de tensão (VTCD):** método das posições de falta na rede do ONS (`curto.js`), com matriz de impedâncias e usinas síncronas, somado às faltas de média tensão da região. Essas faltas têm um modelo só delas (`faltas.json`, LightGBM, 22 meses de março de 2024 a outubro de 2026). Não há medição pública de afundamento para validar o número final.

| Faltas de média tensão por hora, variação explicada | Fórmula anterior | Modelo novo |
|---|---|---|
| Novembro e dezembro de 2025, temporada de temporais | 17,4% | 26,3% |
| Setembro e outubro de 2026 | 13,8% | 18,2% |
| Setembro e outubro de 2026, 1 h antes, com a medição ao vivo | não testado | 23,6% |

### Rua ou subestação como referência (`eletrica.js`)
A pessoa escolhe uma rua, um CEP, uma subestação ou um toque no mapa. O SGIP acha o alimentador mais próximo e calcula para aquele ponto:
- resistência, reatância, indutância, curto-circuito e X/R, com o cabo de cada trecho desde a subestação (BDGD);
- queda de tensão com a carga média e de pico, repartida pela potência dos transformadores;
- oscilações por ano abaixo de 90, 70 e 50% da tensão, pela posição das faltas em cada alimentador da mesma barra, mais as linhas do ONS;
- ordem de ressonância entre os capacitores e a rede. É triagem: não há medição pública de harmônicos.

A leitura do especialista segue regras fixas sobre esses números; não é um modelo de linguagem. As premissas estão marcadas como PREMISSA no código.

**Histórico por alimentador.** Prever as faltas de 2026 com o histórico de 2024 e 2025 de cada barra errou em média 15 faltas, contra 22 usando a média da região (4.993 barras, 18 distribuidoras em que o nome do alimentador casa com o cadastro). Nas outras, as faltas da região são repartidas pela extensão da rede.

Os dados ficam no ramo `eletrica`, gerados pelo mesmo fluxo manual da rede de distribuição.

O estudo do histórico (quedas de usinas, queimadas, calor e vento) está em [`pesquisa/HISTORICO.md`](pesquisa/HISTORICO.md).

## Cálculos (`calculos.js`)
- **Térmica do condutor:** balanço térmico em regime permanente, método IEEE 738.
- **Queda de tensão:** modelo pi nominal com resistência corrigida pela temperatura e carga por hora e calor.
- **Afundamento:** divisor de impedâncias, faltas sorteadas ao longo da linha.
- **Incerteza:** Monte Carlo com a divergência entre ECMWF, GFS e ICON.
- **Falha:** regressão de Poisson bayesiana com rajada, chuva, CAPE, trovoada, calor e queimada próxima. Aprende com as falhas registradas e mede o próprio acerto (Brier).

Parâmetros marcados como PREMISSA no código são estimativas típicas. Os resultados não substituem estudo elétrico nem a operação do sistema.

## Fontes
Open-Meteo (CC BY 4.0, plano grátis só para uso não comercial), ONS (SINDAT e dados abertos), ANEEL, Enel, CPFL, Copel, INPE, Defesa Civil, NASA GIBS, Esri e OpenStreetMap. Veja também o arquivo `NOTICE`.

## Desenvolvimento
`node --test testes/*.test.mjs` roda os testes. `python -m http.server` abre o site localmente.

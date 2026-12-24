# SGIP Clima

Risco de falta de energia hora a hora em qualquer cidade do Brasil, com clima, linhas de transmissão e dados públicos. Black and White, Technology Ahead of Time.

**Site:** https://golliasblack.github.io/sgip-clima/

Tudo roda no GitHub: o Pages serve o site e o Actions coleta os dados, treina o modelo e envia os alertas. Quem abre o link escolhe a cidade e já usa. Nome, cidade e linhas próprias ficam só no aparelho da pessoa.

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

## Câmeras
A lista pública fica em `cameras.json`. Com uma chave grátis da Windy Webcams no segredo `WINDY_KEY`, o robô acrescenta as câmeras do Brasil que ela tem.

## Segurança
- Linhas, falhas e câmeras do administrador ficam criptografados (AES-256-GCM) em `dados/`. As senhas não são guardadas em lugar nenhum: elas abrem uma chave protegida por PBKDF2 com 600 mil rodadas.
- O arquivo criptografado é público, então a proteção depende da força das senhas.
- Não há recuperação de senha. Se o master perder a dele, os dados privados se perdem.
- Não cadastre dados da empresa sem autorização.

## Como a falta de energia é prevista
- **Partida:** média do Brasil em 2025 (ANEEL), 9,30 horas e 4,66 interrupções por consumidor no ano, ou 10,6 clientes sem luz em cada 10 mil a qualquer momento.
- **Clima por hora:** rajada, chuva, CAPE, trovoada e calor, numa malha de 1 grau, renovada a cada 3 horas. Cada hora herda parte do tempo ruim das duas anteriores.
- **Aprendizado:** a cada coleta, o modelo compara com os clientes sem luz publicados por Enel (SP, RJ, CE), CPFL e RGE e reajusta os pesos (regressão de Poisson bayesiana). A Copel entra no mapa, mas não no treino, porque não informa o total de clientes.
- **Placar:** o erro é medido em dados que o modelo ainda não tinha visto e aparece em *Fontes e limites*.
- **Níveis:** atenção a partir de 3 vezes o comum, alto 6, crítico 12.
- **Limite:** não prevê defeito em transformador, poda ou manobra de uma rua.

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

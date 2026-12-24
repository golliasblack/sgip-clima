# SGIP Clima

Previsão do tempo e risco de falha e queda de tensão em linhas elétricas. Black and White, Technology Ahead of Time.

**Site:** https://golliasblack.github.io/sgip-clima/

Tudo roda no GitHub: o Pages serve o site e o Actions coleta os dados e envia os alertas a cada hora.

## Primeiro acesso do master
1. Crie um [token do GitHub](https://github.com/settings/personal-access-tokens/new): *Only select repositories* > `sgip-clima`, permissão **Contents: Read and write**.
2. No site, abra **Entrar**, informe o e-mail do master, crie uma senha nova e cole o token.
3. Em **Conta > Segurança**, copie a chave do robô e salve como segredo `COFRE_CHAVE` em [Settings > Secrets > Actions](https://github.com/golliasblack/sgip-clima/settings/secrets/actions). Sem isso o robô não calcula as suas linhas nem envia alertas.

## Alertas
Cadastre os segredos do canal que quiser usar em *Settings > Secrets and variables > Actions*. Para testar: *Actions > Coletar dados e avisar > Run workflow* e marque a mensagem de teste.

| Canal | Segredos | Como as pessoas recebem |
|---|---|---|
| Celular (ntfy) | `NTFY_TOPICO`: um nome longo e difícil de adivinhar | Instalam o app ntfy e assinam o mesmo nome |
| Telegram | `TELEGRAM_BOT_TOKEN` (criado no @BotFather) e `TELEGRAM_CHAT_ID` (ex.: `@seucanal`) | Entram no canal do Telegram |
| WhatsApp | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_PARA` (números com 55 e DDD, separados por vírgula) e `WHATSAPP_MODELO` | Precisa de conta WhatsApp Business na Meta e de um modelo de mensagem aprovado, com uma variável no corpo |
| GitHub | Variável (não segredo) `AVISAR_ISSUE` = `true` | Seguem o repositório (*Watch*) e recebem e-mail |

Avise e obtenha autorização de quem vai receber mensagens no WhatsApp.

## Segurança
- Linhas, falhas, câmeras e nomes ficam criptografados (AES-256-GCM) em `dados/`. As senhas não são guardadas em lugar nenhum: elas abrem uma chave protegida por PBKDF2 com 600 mil rodadas.
- O arquivo criptografado é público, então a proteção depende da força das senhas. O site gera senhas de 20 caracteres para as pessoas.
- Ao remover alguém, a chave muda. O que a pessoa já baixou antes continua com ela.
- Não há recuperação de senha. Se o master perder a dele, os dados privados se perdem.
- Não cadastre dados da empresa sem autorização.

## Cálculos (`calculos.js`)
- **Térmica do condutor:** balanço térmico em regime permanente, método IEEE 738.
- **Queda de tensão:** modelo pi nominal com resistência corrigida pela temperatura e carga por hora e calor.
- **Afundamento:** divisor de impedâncias, faltas sorteadas ao longo da linha.
- **Incerteza:** Monte Carlo com a divergência entre ECMWF, GFS e ICON.
- **Falha:** regressão de Poisson bayesiana com rajada, chuva, CAPE, trovoada, calor e queimada próxima. Aprende com as falhas registradas e mede o próprio acerto (Brier).

Parâmetros marcados como PREMISSA no código são estimativas típicas. Os resultados não substituem estudo elétrico nem a operação do sistema.

## Fontes
Open-Meteo (CC BY 4.0, plano grátis só para uso não comercial), INPE, Defesa Civil, ONS, NASA GIBS, Esri, CARTO e OpenStreetMap.

## Desenvolvimento
`node --test testes/*.test.mjs` roda os testes. `python -m http.server` abre o site localmente.

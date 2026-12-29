# Continuar o projeto IP Lojas no PC

## Como usar este arquivo

1. Descompacte o `ip-lojas.zip` numa pasta do PC, por exemplo `C:\Projetos\ip-lojas`.
2. No Claude Desktop, abra o **Claude Code** e escolha essa pasta.
3. Copie o texto do quadro abaixo e cole como primeira mensagem.

---

```
Estou continuando o projeto "IP Lojas" que está nesta pasta. Leia o README.md e o CONTINUAR.md.

Resumo: é um app Android (Kotlin, WorkManager) que roda em cada loja dos meus clientes,
descobre o IP externo 1x por dia e envia para uma Planilha Google via Apps Script
(servidor-apps-script/Code.gs). Na aba "Lojas" fica o IP atual de cada loja.

Situação: o código foi escrito mas AINDA NÃO FOI COMPILADO nem testado (o ambiente
anterior não tinha Android SDK). Próximo passo: compilar o APK aqui no meu PC,
corrigir eventuais erros de build e me ajudar a instalar e testar.
```

---

## Situação atual

| Parte | Estado |
|---|---|
| Receptor (Apps Script + Planilha) | PUBLICADO em 01/12/2026: planilha "IPs das Lojas", projeto "IP Lojas" (URL /exec em Implantar › Gerenciar implantações; TOKEN só no Code.gs publicado) |
| App Android | COMPILADO em 01/12/2026 no PC (JDK 17 Temurin + SDK em %LOCALAPPDATA%\Android\Sdk): app\build\outputs\apk\release\app-release.apk |
| Build automático no GitHub | Workflow pronto (`.github/workflows/build-apk.yml`) |
| Teste em aparelho real | Não feito |

## Próximos passos

1. **Planilha:** siga o passo 1 do `README.md`, publique o Apps Script e anote a URL `/exec` e o TOKEN.
2. **APK:** escolha uma das opções.
   - No Android Studio: *Open* → pasta do projeto → aguarde o Gradle sincronizar → **Build → Build APK(s)**.
   - No terminal, com o Android SDK instalado: `gradlew.bat assembleRelease`.
     O APK sai em `app\build\outputs\apk\release\`.
3. **Teste:** instale num Android no Wi-Fi, preencha os campos, toque em "Enviar agora" e confira a linha na planilha.
4. **Implantação:** instale em cada loja usando sempre o mesmo nome de Cliente/Loja.

## Decisões já tomadas (para não refazer)

- **Destino dos dados:** Planilha Google via Apps Script. É grátis e não precisa de servidor.
- **Segurança:** token compartilhado, definido no `Code.gs` e digitado no app.
- **Rede:** o app só envia via Wi-Fi ou cabo. Pelos dados móveis o IP seria da operadora.
- **Consulta do IP:** api.ipify.org, com reserva em icanhazip.com, ifconfig.me e checkip.amazonaws.com.
- **Android:** mínimo Android 8 (minSdk 26), alvo SDK 35, AGP 8.7.3, Kotlin 2.0.21, Gradle 8.14.3, Java 17.
- **APK:** o release é assinado com a chave de debug, para instalar manualmente (fora da Play Store).

## Ideias para depois (opcional)

- Enviar mais de uma vez por dia, ou também quando o Wi-Fi reconectar.
- Restringir ao Wi-Fi da loja, conferindo o nome da rede (SSID). Isso exige a permissão de localização.
- Pré-configurar URL e Token no APK para só digitar Cliente/Loja em cada loja.
- Assinar com uma chave própria para poder atualizar o app sem desinstalar.

## Mudanças de 01/12/2026 (versão 1.1)

- 1º acesso pede só **Telefone (com DDD)** e **Nome da loja**; depois mostra "Tudo pronto" e o app roda sozinho.
  Ler o número do chip foi descartado: exige permissão de telefone e quase sempre vem vazio.
- URL e TOKEN embutidos no APK, lidos de `servidor.properties` (fora do Git; modelo em `servidor.properties.example`).
  No GitHub Actions: variáveis de ambiente `SERVIDOR_URL` e `SERVIDOR_TOKEN`.
- Planilha: coluna "Cliente" virou "Telefone" (o app manda o telefone no campo `cliente`). Apps Script na versão 2, mesma URL.
- Compilar: `$env:JAVA_HOME="C:\Program Files\Eclipse Adoptium\jdk-17.0.21.10002-hotspot"; .\gradlew.bat assembleRelease`

## Mudanças de 01/12/2026 (versão 1.2)

- Envio 2x por dia: manhã (9h) e tarde (15h). Cada turno é um OneTimeWork único (`envio-ip-manha`/`envio-ip-tarde`)
  que, ao terminar, agenda o do dia seguinte (APPEND_OR_REPLACE). Sem Wi-Fi: tenta de novo (30 min, exponencial, até 5x).
  O Android pode atrasar alguns minutos (modo de economia).
- "Enviar agora (teste)": roda na hora, 1 tentativa, e mostra uma janela "✅ Enviado com sucesso" / "❌ Não foi enviado"
  com o motivo. O turno do teste é pela hora (antes do meio-dia = manhã).
- Planilha (Apps Script versão 4): aba Lojas = Telefone, Loja, Data, Manhã (9h), Tarde (15h), Última atualização,
  IP anterior, IP mudou em, Tipo de rede, Aparelho, Versão app. Dia novo limpa Manhã/Tarde (só os IPs de hoje).
  Data gravada como texto (apóstrofo), senão a planilha vira data e a comparação do dia falha.
  Historico ganhou a coluna Turno. A aba antiga ficou como "Lojas (antigo)".

## Chave de assinatura própria (01/12/2026, versão 1.3)

- Pasta `assinatura/` (fora do Git): `ip-lojas.jks` + `assinatura.properties` (alias e senha).
  Certificado "CN=IP Lojas, C=BR", SHA-256 86:BC:6F:FE:...:81:BB. Validade ~27 anos.
- FAZER CÓPIA DE SEGURANÇA da pasta `assinatura/`: sem ela não dá para atualizar o app nas lojas
  (outra chave = Android recusa atualizar; teria de desinstalar e instalar em cada loja).
- Sem a pasta, o build de release sai SEM assinatura (não instala) — de propósito, para não gerar APK com outra chave.
- Quem tinha a versão 1.0–1.2 (chave de debug) precisa DESINSTALAR uma vez antes de instalar a 1.3.
- O GitHub Actions (build-apk.yml) não tem a chave: o APK de lá sai sem assinatura.

## Atualização automática e ícone (01/12/2026, versão 1.6)

- Ícone: "GRUPO STI" com circuitos (recorte do logo da Área de Trabalho), fundo branco
  (`res/drawable-nodpi/ic_launcher_fg.png`, adaptativo).
- `Atualizador.kt`: o app pergunta ao Apps Script (`GET <URL>?acao=versao`) a versão atual. Se o código for maior
  que o instalado: ao ABRIR o app mostra "Nova versão disponível" (Depois / Atualizar); nos envios das 9h/15h mostra
  NOTIFICAÇÃO (1x por dia por versão). Atualizar = baixa o APK (barra de progresso) para cache/atualizacao/ e abre a
  tela padrão do Android (ACTION_INSTALL_PACKAGE via FileProvider `${applicationId}.arquivos`); a pessoa confirma.
  1ª vez pede "Permitir desta fonte" para o próprio IP Lojas.
  ATENÇÃO (01/12/2026): a 1.6 usava PackageInstaller + BroadcastReceiver e NÃO FUNCIONOU no Samsung (Android 14/15
  bloqueia abrir a confirmação a partir do receiver): baixava e nada acontecia. Trocado na 1.8. Quem tem a 1.6
  precisa instalar à mão uma vez. TESTADO em 01/12/2026: tablet Samsung SM-X216B atualizou 1.9 -> 2.0 pela janela.
  Android 13+: pede permissão de notificação no cadastro (ou 1x ao abrir, para quem já tinha cadastro).
- Servidor (Apps Script versão 5): aba "Versao" da planilha, linha 2 = código | nome (com apóstrofo, senão vira data) |
  link. Link fixo do APK no Drive (pasta APK, "qualquer pessoa com o link" = leitor):
  (link de download direto do APK no Drive; o atual fica na aba "Versao" da planilha)
  (`confirm=t` pula o aviso de "verificação de vírus" que o Drive mostra para APK). Substituir o arquivo mantém o link.
- Publicar versão nova: subir versionCode/versionName -> `publicar-versao.ps1` -> esperar o Drive sincronizar ->
  mudar a aba "Versao". Quem está na 1.5 ou antes precisa instalar a 1.6 à mão (não tem o atualizador).
- Risco aceito pelo usuário: com o link aberto, quem pegar o APK pode ler o TOKEN (só daria para mandar IPs falsos).

## Planilha com cores e IP como texto (03/12/2026, Apps Script versão 6)

- Visual: aba Lojas primeiro (etiqueta laranja), cabeçalho marinho (Manhã/Tarde em laranja), zebrado, sem grade.
  Cores automáticas (formatação condicional, fórmulas com ";" porque a planilha é pt-BR): linha vermelha = loja não
  enviou hoje; IP anterior/IP mudou em laranja = mudou hoje; Manhã vazia após 10h / Tarde vazia após 16h = amarelo;
  IP recebido = verde. Historico: turno manhã (amarelo) / tarde (azul).
- BUG corrigido: em pt-BR, IP com todos os grupos de 3 dígitos (ex. 186.194.170.196) virava NÚMERO (pontos = milhar)
  e ainda gerava "IP mudou" falso. Colunas de IP marcadas como texto e o servidor grava com apóstrofo (`txt_`).
  5 valores estragados de 03/12 corrigidos à mão.

## Relógio de Ponto (04/12/2026, Apps Script versão 7)

- Coluna "Relógio de Ponto" na aba Lojas (criada pelo usuário; achada pelo NOME do cabeçalho, pode mudar de lugar):
  link do relógio da loja (ex. `203.0.113.45:9090/#page=login`). A cada envio, se o link tem um IP diferente do novo,
  o servidor troca SÓ o IP (`atualizarRelogio_`) e regrava como link clicável (sem `https://` no texto, o link ganha).
  Link com nome (ddns) e célula vazia ficam iguais. Testado com uma loja de teste (apagada depois).
- PREENCHER SOZINHO (04/12/2026, pedido do usuário: "quando entrar número novo"): `preencherRelogios` roda todo dia às
  10h e 16h (acionadores criados por `criarAcionadores`, rodar 1x no editor). Loja SEM link: abre https://IP:9090; se
  for relógio Control iD (ou "Erro de SSL" do Google, que um dos relógios dá), preenche o link. Loja sem relógio
  ("Endereço não disponível") fica vazia e é testada de novo no dia seguinte. Permissões novas: serviço externo e
  execução em segundo plano; se o Google pedir de novo, rodar `autorizar` no editor. Os acionadores usam o código
  salvo (não precisa de nova implantação).
- SEM PORTA (04/12/2026, aviso do usuário): lojas com configuração antiga têm o relógio sem porta
  (`https://IP/#page=login`, ex. Vila Branca). `preencherRelogios` testa `:9090` e depois sem porta; o link sai no
  formato que achou. "Erro de SSL" do Google conta como relógio nos dois casos (os Control iD dão esse erro).
- AVISO NO WHATSAPP (05/12/2026, Apps Script versão 8, pedido do usuário): quando o IP do link do relógio é trocado,
  `avisarWhats_` manda ao número Particular "IP da loja mudou" (loja, telefone, IP novo e antigo, link do relógio).
  SAI DA CONEXÃO GrupoSTI (nunca a Achadinhos) pela API da plataforma (POST api.chatbotsti.com.br/api/messages/send,
  Bearer = "Token para integração externa" da conexão). Propriedades do script (fora do código):
  `ZAP_TOKEN_GRUPOSTI` (token da GrupoSTI, 30 letras) e `WHATS_AVISO` (55 + DDD + número). Teste: rodar `testarAviso`
  no editor (05/12: HTTP 200 SUCCESS). 401 ERR_SESSION_EXPIRED = token errado. CUIDADO: o ↻ verde ao lado do token na
  plataforma gera um token NOVO (só vale se salvar a conexão; aí é preciso trocar aqui também).
- RESUMO DIÁRIO (07/12/2026, pedido do usuário: avisar também quando NÃO houve mudança): `resumoDiario` roda às 10h e
  16h (acionadores de `criarAcionadores`, junto com `preencherRelogios`) e manda ao Particular "IP Lojas — data (manhã/
  tarde)": lojas que mudaram de IP hoje (IP novo, antigo e link do relógio) ou "Nenhuma loja mudou de IP hoje", quantas
  enviaram o IP no turno e quais faltam. `enviarTodosRelogios` (rodar à mão) manda o link de todas as lojas.
- TURNO PELA HORA DO SERVIDOR (07/12/2026, v9; a loja Max caía na coluna das 15h de manhã): o `doPost` não usa mais o
  `turno` que o app manda; antes do meio-dia = Manhã, depois = Tarde. Causa: o envio da tarde que fica preso (celular
  desligado/sem internet) sai na manhã seguinte ainda marcado "tarde". O app não precisou mudar.
- AVISO QUE NÃO CHEGOU (07/12/2026, v10): a GMA mudou de IP às 15:00 e o usuário não recebeu o aviso; não deu para saber
  o motivo (execução do app da Web não mostra registro). Mudanças: aviso sai SEMPRE que o IP muda (antes só quando o link
  do relógio era trocado: loja sem link ou com link ddns não avisava), 2 tentativas, fora da trava, e cada tentativa fica
  na aba "Avisos" (data, resposta da plataforma, mensagem) — é lá que se confere se um aviso saiu. Testado pelo app
  publicado (/exec): HTTP 200 SUCCESS. "SUCCESS" na aba e mensagem não chegou = problema na plataforma/conexão GrupoSTI.
- LOJA RENOMEADA NA PLANILHA (07/12/2026, v10): o usuário trocou "O Boticário Jacarei Shopping" por "JC2 Jacarei Shopping"
  na planilha e o app (que manda o nome antigo) criou uma linha nova. Agora, sem linha com telefone + nome iguais, vale a
  única linha com aquele telefone (o nome da planilha fica). Dá para renomear a loja direto na planilha.
- ORDEM DO TESTE DO RELÓGIO E LOJA NOVA (08/12/2026, v11, pedido do usuário): `TENTATIVAS_RELOGIO` = SEMPRE porta 9090
  (https), depois porta 80 (http; só vale com resposta 200 + "Control iD") e depois sem porta (https). Link da porta 80
  fica escrito com `http://`. Loja NOVA (linha criada no doPost) ou IP novo numa loja sem link -> aviso "🆕 Loja nova" e
  `agendarTesteRelogio_` cria um acionador de uma vez só (~1 min) para `testarRelogioLojaNova`, que roda
  `preencherRelogios(true)`: preenche o link, avisa "⏰ Relógio de ponto encontrado" ou "⚠️ Não achei relógio" no
  WhatsApp. Os acionadores das 10h e 16h continuam (só avisam quando acham). Testado no editor em 08/12: Tauste, as 3
  tentativas na ordem, nada respondeu, aviso HTTP 200. O caminho pelo doPost (loja nova de verdade) ainda NÃO foi visto
  rodando: conferir na próxima loja nova (aba Avisos + Acionadores).
- VERSÃO PARA WINDOWS (08/12/2026, pedido do usuário: "o mais simples"): pasta `windows/`. `enviar-ip.ps1` faz o mesmo
  envio do app (mesmo servidor e campos; aparelho "PC <nome>", versão "win-1.0"; URL/TOKEN = marcas `@@URL@@`/`@@TOKEN@@`).
  `instalar.ps1` (aberto pelo "Instalar IP Lojas.bat", pede administrador): pergunta telefone e loja, copia para
  C:\ProgramData\IPLojas (config.json, log.txt) e cria a tarefa agendada "IP Lojas" (9h e 15h, conta SYSTEM, roda ao
  ligar se perdeu a hora, repete 5x a cada 30 min se falhar) + envio de teste. `desinstalar.ps1` remove.
  GERAR O PACOTE: `powershell -ExecutionPolicy Bypass -File .\windows\montar-pacote.ps1` -> põe URL/TOKEN do
  servidor.properties e gera build\IP-Lojas-Windows.zip + cópia em Downloads (o .zip tem o TOKEN: NÃO vai para o Git).
  TESTADO em 08/12 16:07 no notebook (só o enviador, loja "TESTE WINDOWS", apagada depois): linha criada, aviso "Loja
  nova" e o acionador testarRelogioLojaNova rodou sozinho 1 min depois (caminho do doPost da v11 conferido). O INSTALADOR
  (tarefa agendada, janela de administrador) ainda NÃO foi rodado num PC. ATENÇÃO: IP que não responde demora ~50 s por
  porta (154 s no teste). LIMITE DE TEMPO (v12, 08/12/2026): `LIMITE_TESTE_MS` = 3 min; passou disso não começa outra
  loja (ficam para as 10h/16h e o aviso da loja nova diz "⏳ Não deu tempo de testar"); as lojas são testadas de BAIXO
  para CIMA (a nova primeiro). Rodado no editor (Tauste, 1 s); o corte por tempo em si não foi provocado num teste.
  MENOS AVISOS (v13, 08/12/2026, usuário: "não preciso dessas informações"): saíram a linha "⏰ Vou testar o relógio…" do
  aviso de loja nova e os avisos "⚠️ Não achei relógio"/"⏳ Não deu tempo" (ficam só no registro da execução). Continuam:
  "🆕 Loja nova" (nome, telefone, IP), "⏰ Relógio de ponto encontrado", "🔄 IP da loja mudou" e o resumo das 10h/16h.
  INSTALADOR TESTADO de verdade em 08/12 16:21 (PC "MONITORAMENTO", loja "Sala de Monitoramento", cabo): linha criada e o
  relógio achado sozinho na porta 9090. Falta ver a tarefa agendada disparar (09/12 às 9h).
  Os .ps1 precisam de UTF-8 COM BOM (acentos no PowerShell 5.1). Sem atualização automática: versão nova = instalar de novo.

- MENSAGEM DIÁRIA PARA A CLIENTE (09/12/2026): `enviarRelogiosCliente` manda UMA mensagem com o link do relógio de todas as
  lojas que têm link (só nome + link), pela conexão GrupoSTI. Destino e nome nas Propriedades do script `WHATS_CLIENTE` e
  `NOME_CLIENTE` (fora do Git). Acionador todo dia ~9h30 (`ligarEnvioCliente`; parar com `desligarEnvioCliente`).
  Cumprimento: 7 versões em `CUMPRIMENTOS_CLIENTE`, uma por dia em rodízio (a 1ª é o texto do usuário). 1º envio real em
  09/12 16:47 (a cliente recebeu). Filtro ligado nas abas Lojas e Historico.
- LOJA NOVA (v14, 09/12/2026, pedido do usuário): o doPost guarda a loja nova em `LOJAS_NOVAS` (propriedade do script) e o
  teste do relógio (~1 min depois) decide: relógio respondeu -> link na planilha, aviso a você E mensagem à cliente
  ("Chegou uma loja nova! Segue o link do relógio de ponto, já testado e funcionando", `avisarClienteLojaNova_`); não
  respondeu -> "⚠️ Loja nova sem acesso ao relógio" SÓ para o WHATS_AVISO (a cliente não recebe nada). Testado com a
  Oboticario Galo Branco (sem acesso nas 3 portas): só o aviso a você saiu.
- PORTA 8090 (v15, 10/12/2026, pedido do usuário: algumas lojas usam): o teste do relógio agora tenta porta 9090 (https),
  8090 (http), 8090 (https), 80 (http) e sem porta (https). Limite do teste caiu para 100 s (5 tentativas por loja).
  `preencherRelogios(aviso, tentativas)` aceita uma lista de tentativas (para testar só uma porta). Teste em 10/12: a
  loja que estava sem link desde 09/12 respondeu na 8090 (https); a Tauste continua sem acesso.
- TROCA DE IP -> CLIENTE (v16, 11/12/2026, pedido do usuário): quando o IP muda e o link é trocado, o doPost guarda a loja em
  `LOJAS_MUDARAM` e, ~1 min depois, `testarLojasMudaram_` testa o link novo (2 tentativas): respondeu -> a cliente recebe só o
  link dessa loja; não respondeu -> aviso só para o WHATS_AVISO. Se a troca foi antes da mensagem diária (9h30;
  `CLIENTE_ENVIO_DIA`), a própria mensagem diária leva o link. Testado em simulação; a 1ª troca real ainda não aconteceu.
- CLIENTE SÓ EM DIA ÚTIL (v17, 12/12/2026, pedido do usuário: ela trabalha de segunda a sexta): todo envio para a cliente passa por
  `enviarCliente_`, que não manda nada em sábado, domingo e feriado (`ehDiaUtil_`: nacionais, Sexta-feira Santa e 9 de julho).
  Carnaval, Corpus Christi, emendas e municipais ficam de fora: para incluir, propriedade `FERIADOS_EXTRA` ("24/12, 09/02/2027").
  A mensagem diária do próximo dia útil leva todos os links, já com as mudanças. Os avisos do WHATS_AVISO saem todo dia.
- SEM ENVIO DE 15 A 18/12/2026: a VPS da plataforma de WhatsApp foi reinstalada em 14/12 e o token da conexão GrupoSTI mudou
  (erro "401 ERR_SESSION_EXPIRED" na aba Avisos). Sempre que o token da conexão mudar na plataforma, colar o novo na
  propriedade `ZAP_TOKEN_GRUPOSTI` (Configurações do projeto › Propriedades do script). Corrigido em 18/12 ~09:58.
- SÓ LINKS QUE FUNCIONAM (v18, 18/12/2026, pedido do usuário): a mensagem diária testa o link de cada loja na hora
  (`linkResponde_`, 2ª tentativa 15 s depois só nos que falharam, sem 2ª se o 1º teste passou de 3 min). Responde -> vai com o
  link (mesmo sem o IP de hoje). Não responde -> fica de fora e vai no aviso "⏳ Estas lojas ainda não atualizaram o IP hoje: …
  Assim que cada uma atualizar, envio o link por aqui." e o dono recebe a lista. As lojas de fora ficam em `PENDENTES_CLIENTE`
  ({dia, lojas}); quando uma delas manda o IP no mesmo dia (mesmo sem mudar), o doPost marca para teste e `testarLojasMudaram_`
  manda o link dela ("Esta loja acabou de atualizar o IP…") só se o relógio responder. Testado em 18/12 sem enviar (21 lojas ok,
  1 de fora).
- PLANILHA PAROU DE GRAVAR DE 19 A 21/12/2026: a coluna Data da aba Lojas ganhou uma lista suspensa (validação) que só aceitava
  "16/12/2026" e "18/12/2026"; o Google recusava a gravação de TODAS as lojas (o Historico continuava recebendo). Sintoma:
  Historico em dia e aba Lojas parada, "Enviaram o IP: 0". Corrigido tirando a lista e repondo os dados pelo Historico. Na v19 o doPost
  apaga a validação da linha antes de gravar (`clearDataValidations`) e, se a gravação falhar, avisa o WHATS_AVISO
  (`avisarErro_`, 1 vez por hora). Não pôr lista suspensa nas colunas C a K.
- MENSAGEM DIÁRIA COM LIMITE DE TEMPO (v19): em 21/12 não saiu (sem registro na aba Avisos; "Tempo limite atingido": muitos relógios sem
  resposta, ~50 s cada, e o Google corta em 6 min). Depois de 4 min não testa mais: as lojas que faltaram vão com o link se
  mandaram o IP hoje; senão, no aviso.
- VÁRIAS PESSOAS RECEBEM OS LINKS (v20, 29/12/2026): `WHATS_CLIENTE` e `NOME_CLIENTE` aceitam mais de uma, separadas por ";" e na
  mesma ordem (`clientes_`). Todas recebem as mesmas mensagens (diária, IP mudou, loja nova), cada uma com o seu nome (`{nome}` no
  texto, `comNome_`). Se falhar para uma, as outras recebem e o WHATS_AVISO é avisado. Hoje são 2 pessoas. Para incluir ou tirar
  alguém, mudar as duas propriedades (não precisa publicar de novo).

# IP Lojas

App Android que fica no aparelho de cada loja e **envia o IP externo da internet da loja duas vezes por dia**
(9h e 15h) para uma **Planilha Google**. Quem dá suporte abre a planilha e vê, numa linha por loja, o IP da
manhã e o da tarde, sem precisar ligar para ninguém.

Feito pelo **GrupoSTI Soluções em Tecnologia**.

```
[Android na loja] --9h/15h--> descobre o IP (ipify e reservas) --> Apps Script --> Planilha Google
        ^                                                             |
        └-------- "tem versão nova?" (aviso + atualização) <----------┘
```

## O que ele faz

- **Cadastro só no 1º acesso:** telefone com DDD e nome da loja. Depois o app roda sozinho, em segundo plano,
  mesmo fechado e depois de reiniciar o aparelho (WorkManager).
- **Dois envios por dia:** manhã (9h) e tarde (15h). Sem Wi-Fi na hora, tenta de novo (espera crescente, até 5x).
  Pelos dados móveis ele **não envia**, porque o IP seria o da operadora.
- **Teste na hora:** botão "Enviar agora" com resposta na tela ("✅ Enviado com sucesso" ou o motivo do erro).
- **Planilha organizada:** aba *Lojas* com Telefone, Loja, Data, Manhã, Tarde, IP anterior e quando mudou (só os IPs
  do dia); aba *Historico* com todos os envios.
- **Atualização do app fora da Play Store:** o servidor informa a versão atual; o app avisa com uma janela ao abrir
  e com notificação nos envios, baixa o APK (barra de progresso) e abre o instalador do Android.

## Tecnologias

- **Android:** Kotlin, WorkManager, FileProvider, `HttpURLConnection` (sem bibliotecas de rede).
  minSdk 26 (Android 8), targetSdk 35, AGP 8.7, Kotlin 2.0, Java 17.
- **Servidor:** Google Apps Script publicado como App da Web, gravando numa Planilha Google
  (`LockService` para envios simultâneos).
- **Distribuição:** APK assinado com chave própria, hospedado no Google Drive.

## Estrutura

```
app/src/main/java/br/com/iplojas/
  MainActivity.kt     telas (cadastro, "tudo pronto", teste, atualização)
  IpWorker.kt         agendamento das 9h e 15h (WorkManager)
  IpReporter.kt       descobre o IP e envia ao servidor
  Atualizador.kt      confere a versão, notifica, baixa e abre o instalador
  Config.kt           dados salvos no aparelho
servidor-apps-script/Code.gs   receptor (cole no Apps Script da planilha)
publicar-versao.ps1            compila e publica uma versão nova
TUTORIAL-INSTALACAO.html       guia de instalação para as lojas
```

## Como montar o seu

1. **Planilha + Apps Script:** crie uma planilha, abra *Extensões › Apps Script*, cole `servidor-apps-script/Code.gs`,
   troque o `TOKEN` por uma senha longa e publique em *Implantar › Nova implantação › App da Web*
   (executar como você, acesso "Qualquer pessoa"). Guarde a URL `/exec`.
2. **Configuração do app:** copie `servidor.properties.example` para `servidor.properties` e preencha `URL` e `TOKEN`.
   Esse arquivo fica fora do Git; a URL e o token entram no APK na compilação.
3. **Chave de assinatura:** crie uma com o `keytool` em `assinatura/` e o arquivo `assinatura/assinatura.properties`
   (`ARQUIVO`, `ALIAS`, `SENHA`). Também fica fora do Git. Sem ela o APK de release sai sem assinatura.
4. **Compilar:** `gradlew assembleRelease` (precisa do JDK 17 e do Android SDK 35).
   O APK sai em `app/build/outputs/apk/release/`.
5. **Atualizações:** a aba *Versao* da planilha diz o código, o nome e o link do APK da versão atual
   (`GET <URL>?acao=versao`).

## Segurança

- Token compartilhado entre o app e o Apps Script; o servidor recusa envios sem ele.
- O app só manda IP, telefone, nome da loja, tipo de rede, modelo do aparelho e versão. Não usa localização,
  contatos nem mensagens.
- `servidor.properties`, a pasta `assinatura/` e `local.properties` nunca vão para o Git.

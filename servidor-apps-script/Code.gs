// Receptor de IPs das lojas — Google Apps Script + Google Sheets
//
// Abas criadas automaticamente:
//   - "Lojas":     uma linha por loja, com os IPs DO DIA (manhã 9h e tarde 15h)
//   - "Historico": todos os envios (log completo)
//
// Configure as constantes abaixo e publique como "App da Web" (veja README.md).
// Senha compartilhada com o app. Troque por um texto longo e aleatório.
const TOKEN = 'TROQUE-ESTE-TOKEN';

// E-mail para avisar quando o IP de uma loja MUDAR. Deixe '' para desativar.
const EMAIL_ALERTA = '';

// Quantos dias sem enviar até a loja ser considerada "atrasada".
const DIAS_ATRASO = 3;

const FUSO = 'America/Sao_Paulo';
const ABA_LOJAS = 'Lojas';
const ABA_HIST = 'Historico';
const CAB_LOJAS = ['Telefone', 'Loja', 'Data', 'Manhã (9h)', 'Tarde (15h)', 'Última atualização', 'IP anterior', 'IP mudou em', 'Tipo de rede', 'Aparelho', 'Versão app'];
const CAB_HIST = ['Data/hora', 'Telefone', 'Loja', 'IP', 'Tipo de rede', 'Aparelho', 'Versão app', 'Turno'];
// Posição (base 0) das colunas da aba Lojas
const C_DATA = 2, C_MANHA = 3, C_TARDE = 4, C_ULTIMA = 5, C_IP_ANT = 6, C_MUDOU = 7;

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.token !== TOKEN) return json_({ ok: false, erro: 'token inválido' });

    const cliente = String(d.cliente || '').trim();
    const loja = String(d.loja || '').trim();
    const ip = String(d.ip || '').trim();
    if (!cliente || !loja || !ip) return json_({ ok: false, erro: 'telefone, loja e ip são obrigatórios' });
    if (!/^[0-9a-fA-F.:]+$/.test(ip)) return json_({ ok: false, erro: 'ip inválido' });

    const rede = String(d.rede || '');
    const aparelho = String(d.aparelho || '');
    const versao = String(d.versao || '');
    const agora = new Date();
    const hoje = Utilities.formatDate(agora, FUSO, 'dd/MM/yyyy');
    // Turno pela HORA em que o envio chegou (antes do meio-dia = manhã). O turno que o app manda não vale: um envio
    // da tarde que ficou preso (celular desligado/sem internet) sai na manhã seguinte e caía na coluna errada.
    const turno = Number(Utilities.formatDate(agora, FUSO, 'H')) < 12 ? 'manha' : 'tarde';

    let mudou = false, aviso = '', nova = false, testar = false, mudouLink = null;
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const ss = SpreadsheetApp.getActive();
      aba_(ss, ABA_HIST, CAB_HIST).appendRow([agora, cliente, loja, "'" + ip, rede, aparelho, versao, turno === 'manha' ? 'manhã' : 'tarde']);

      const sh = aba_(ss, ABA_LOJAS, CAB_LOJAS);
      const dados = sh.getDataRange().getValues();
      let linha = -1;
      for (let i = 1; i < dados.length; i++) {
        if (norm_(dados[i][0]) === norm_(cliente) && norm_(dados[i][1]) === norm_(loja)) { linha = i + 1; break; }
      }

      // Nome trocado na planilha (ex.: a loja foi renomeada lá): se o telefone só aparece numa linha, é ela.
      if (linha === -1) {
        const mesmas = [];
        for (let i = 1; i < dados.length; i++) if (norm_(dados[i][0]) === norm_(cliente)) mesmas.push(i + 1);
        if (mesmas.length === 1) linha = mesmas[0];
      }

      let ultimo = '';
      if (linha === -1) {
        nova = true;
        sh.appendRow([cliente, loja, "'" + hoje, turno === 'manha' ? "'" + ip : '', turno === 'tarde' ? "'" + ip : '', agora, '', '', rede, aparelho, versao]);
      } else {
        const r = dados[linha - 1];
        // Último IP conhecido (antes de limpar o dia anterior)
        ultimo = String(r[C_TARDE] || r[C_MANHA] || '');
        let manha = r[C_MANHA], tarde = r[C_TARDE];
        if (dia_(r[C_DATA]) !== hoje) { manha = ''; tarde = ''; }  // dia novo: mostra só os IPs de hoje
        if (turno === 'manha') manha = ip; else tarde = ip;
        mudou = ultimo !== '' && ultimo !== ip;
        // Lista suspensa posta sem querer nestas colunas recusava a gravação (19 a 21/12/2026: todas as lojas pararam)
        sh.getRange(linha, C_DATA + 1, 1, 9).clearDataValidations();
        sh.getRange(linha, C_DATA + 1, 1, 9).setValues([[
          "'" + hoje, txt_(manha), txt_(tarde), agora,  // apóstrofo: grava a data como texto
          txt_(mudou ? ultimo : r[C_IP_ANT]),
          mudou ? agora : r[C_MUDOU],
          rede, aparelho, versao
        ]]);
      }

      // Relógio de Ponto: troca só o IP dentro do link da loja (se a coluna existir).
      // Aviso no WhatsApp sempre que o IP mudou (com ou sem link de relógio) ou que o link foi trocado.
      if (linha !== -1) {
        const link = atualizarRelogio_(sh, dados[0], linha, ip);
        if (mudou && !link) testar = true;  // IP novo numa loja sem link: testa o relógio de novo
        if ((mudou && !link) || (link && link.trocou)) mudouLink = [dados[linha - 1][0], dados[linha - 1][1]];
        // Loja que ficou de fora da mensagem diária de hoje (link não respondia): testa de novo e manda o link
        else if (link && ehPendenteCliente_(dados[linha - 1][0], dados[linha - 1][1])) mudouLink = [dados[linha - 1][0], dados[linha - 1][1]];
        if (mudou || (link && link.trocou)) {
          aviso = `🔄 *IP da loja mudou*\n🏪 ${dados[linha - 1][1]}\n📞 ${cliente}\n🌐 IP novo: ${ip} (antes ${mudou ? ultimo : link.antes})\n\n` +
            (link ? `⏰ *Relógio de ponto:*\n${link.url}` : '⏰ Loja sem link de relógio na planilha');
        }
      }

      if (mudou && EMAIL_ALERTA) {
        MailApp.sendEmail(EMAIL_ALERTA, `IP mudou: ${cliente} / ${loja}`, `Telefone: ${cliente}\nLoja: ${loja}\nIP novo: ${ip}\nTurno: ${turno}\nData: ${agora}`);
      }
    } finally {
      lock.releaseLock();
    }
    // Loja nova: avisa e testa o relógio de ponto (portas de TENTATIVAS_RELOGIO) daqui a ~1 min.
    if (nova) aviso = `🆕 *Loja nova no IP Lojas*\n🏪 ${loja}\n📞 ${cliente}\n🌐 IP: ${ip}`;
    if (nova) marcarLojaNova_(loja);
    if (mudouLink) marcarLojaMudou_(mudouLink[0], mudouLink[1]);
    if (nova || testar || mudouLink) agendarTesteRelogio_();
    if (aviso) avisarWhats_(aviso);  // fora da trava: o aviso pode demorar e não segura os outros envios
    return json_({ ok: true, ip: ip, turno: turno, mudou: mudou });
  } catch (err) {
    avisarErro_(err);
    return json_({ ok: false, erro: String(err) });
  }
}

// Envio que chegou mas não foi gravado: avisa o WHATS_AVISO, no máximo 1 vez por hora.
function avisarErro_(err) {
  try {
    console.log('Erro no doPost: ' + err);
    const cache = CacheService.getScriptCache();
    if (cache.get('erro_doPost')) return;
    cache.put('erro_doPost', '1', 3600);
    avisarWhats_(`🚨 *IP Lojas com erro*\nUma loja enviou o IP, mas a planilha não gravou:\n${String(err).slice(0, 250)}`);
  } catch (e) {
    console.log('Aviso de erro falhou: ' + e);
  }
}

// Abrir a URL no navegador só confirma que o serviço está no ar.
// ?acao=versao responde a versão atual do app (aba "Versao": código, nome, link do APK).
function doGet(e) {
  if (e && e.parameter && e.parameter.acao === 'versao') {
    const sh = aba_(SpreadsheetApp.getActive(), 'Versao', ['Código da versão', 'Nome da versão', 'Link do APK (download direto)']);
    const v = sh.getRange(2, 1, 1, 3).getValues()[0];
    return json_({ ok: true, codigo: Number(v[0]) || 0, nome: String(v[1] || ''), url: String(v[2] || '') });
  }
  return json_({ ok: true, servico: 'ip-lojas' });
}

// Opcional: crie um acionador diário (Acionadores > Adicionar > verificarAtrasadas,
// baseado em tempo, diário) para receber por e-mail as lojas que pararam de enviar.
function verificarAtrasadas() {
  if (!EMAIL_ALERTA) return;
  const sh = SpreadsheetApp.getActive().getSheetByName(ABA_LOJAS);
  if (!sh) return;
  const limite = Date.now() - DIAS_ATRASO * 86400000;
  const atrasadas = sh.getDataRange().getValues().slice(1).filter(r => r[C_ULTIMA] instanceof Date && r[C_ULTIMA].getTime() < limite).map(r => `- ${r[0]} / ${r[1]} (último envio: ${Utilities.formatDate(r[C_ULTIMA], FUSO, 'dd/MM/yyyy HH:mm')})`);
  if (atrasadas.length) {
    MailApp.sendEmail(EMAIL_ALERTA, `${atrasadas.length} loja(s) sem enviar IP há ${DIAS_ATRASO}+ dias`, atrasadas.join('\n'));
  }
}

// Cria a aba se não existir e mantém o cabeçalho atualizado.
function aba_(ss, nome, cab) {
  let sh = ss.getSheetByName(nome);
  if (!sh) {
    sh = ss.insertSheet(nome);
    sh.setFrozenRows(1);
    if (nome === ABA_LOJAS) sh.getRange('C:E').setNumberFormat('@');  // data e IPs como texto
  }
  const atual = sh.getRange(1, 1, 1, cab.length).getValues()[0];
  if (atual.join('|') !== cab.join('|')) {
    sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold');
  }
  return sh;
}

// Data da célula como texto dd/MM/yyyy (a planilha pode devolver Date ou texto).
function dia_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, FUSO, 'dd/MM/yyyy');
  return String(v || '');
}

// Grava como texto (apóstrofo): a planilha em pt-BR transforma IPs como 186.194.170.196 em número.
function txt_(v) { return v === '' || v == null ? '' : "'" + v; }

// Coluna "Relógio de Ponto" (achada pelo nome do cabeçalho): se o link da loja tem um IP diferente do
// IP novo, troca só o IP e mantém o resto (porta, caminho) com o link clicável. Link com nome (ddns) fica igual.
// Devolve { url, trocou, antes } quando a loja tem link (trocado ou não); nada se não tem.
function atualizarRelogio_(sh, cabecalho, linha, ip) {
  const col = cabecalho.findIndex(c => norm_(c) === 'relógio de ponto' || norm_(c) === 'relogio de ponto');
  if (col < 0) return;
  const cel = sh.getRange(linha, col + 1);
  const atual = String(cel.getValue() || '').trim();
  if (!atual) return;
  const comHttp = s => /^https?:\/\//i.test(s) ? s : 'https://' + s;
  const achou = atual.match(/\b\d{1,3}(\.\d{1,3}){3}\b/);
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) || !achou || achou[0] === ip) return { url: comHttp(atual), trocou: false };
  const novo = atual.replace(achou[0], ip);
  cel.setRichTextValue(SpreadsheetApp.newRichTextValue().setText(novo).setLinkUrl(comHttp(novo)).build());
  return { antes: achou[0], url: comHttp(novo), trocou: true };
}

// Aviso no WhatsApp pela plataforma (zap.chatbotsti.com.br), saindo da conexão GrupoSTI.
// Propriedades do script (Configurações do projeto > Propriedades do script), fora do código:
//   ZAP_TOKEN_GRUPOSTI = token da conexão GrupoSTI ("Token para integração externa")
//   WHATS_AVISO        = número que recebe (o Particular), só números com 55 e DDD
// Sem as duas, não avisa. Falha no aviso não atrapalha o envio do IP.
function avisarWhats_(texto) {
  return enviarWhats_(PropertiesService.getScriptProperties().getProperty('WHATS_AVISO'), texto);
}

// Envia para um número (55 + DDD + número) ou um grupo (ID 120363…), pela conexão GrupoSTI.
function enviarWhats_(destino, texto) {
  const p = PropertiesService.getScriptProperties();
  const token = p.getProperty('ZAP_TOKEN_GRUPOSTI');
  const numero = String(destino || '').replace(/\D/g, '');
  if (!token || !numero) { registrarAviso_('não enviou: falta ZAP_TOKEN_GRUPOSTI ou o destino', texto); return false; }
  let res = '';
  for (let t = 1; t <= 2; t++) {  // 2 tentativas
    try {
      const r = UrlFetchApp.fetch(p.getProperty('ZAP_API_URL') || 'https://api.chatbotsti.com.br/api/messages/send', {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + token },
        payload: JSON.stringify({ number: numero, body: texto, noRegister: true }),
        muteHttpExceptions: true
      });
      res = 'HTTP ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 150);
      console.log('Aviso WhatsApp: ' + res);
      if (r.getResponseCode() < 300) { registrarAviso_(res, texto); return true; }
    } catch (e) {
      res = 'falhou: ' + e;
      console.log('Aviso WhatsApp ' + res);
    }
    if (t === 1) Utilities.sleep(3000);
  }
  registrarAviso_(res, texto);
  return false;
}

// Aba "Avisos": cada aviso que o sistema tentou mandar e o que a plataforma respondeu (para conferir depois).
function registrarAviso_(resultado, texto) {
  try {
    aba_(SpreadsheetApp.getActive(), 'Avisos', ['Data/hora', 'Resultado', 'Mensagem']).appendRow([new Date(), resultado, String(texto).slice(0, 400)]);
  } catch (e) {
    console.log('Registro do aviso falhou: ' + e);
  }
}

// Rode no editor para testar o aviso (manda uma mensagem de teste para o número WHATS_AVISO).
function testarAviso() {
  const ok = avisarWhats_('✅ Teste do IP Lojas: os avisos de troca de IP vão chegar aqui, com o link do relógio de ponto.');
  console.log(ok ? 'Aviso enviado' : 'Não enviou: confira ZAP_TOKEN_GRUPOSTI e WHATS_AVISO nas Propriedades do script');
}

// Roda todo dia (acionadores das 10h e 16h, criados por criarAcionadores) e ~1 min depois que chega uma loja
// nova (ou que muda o IP de uma loja sem link; ver agendarTesteRelogio_): loja SEM link no Relógio de Ponto
// -> procura o relógio Control iD no IP da loja, SEMPRE nesta ordem: porta 9090 (https), porta 8090 (http e
// depois https; algumas lojas usam, 10/12/2026), porta 80 (http) e sem porta (https, 443).
// Achou -> preenche o link e avisa no WhatsApp. Loja sem relógio fica vazia (e é
// testada de novo no próximo horário, caso o IP mude ou o relógio seja ligado).
// Loja em que não achou nada: SEM aviso no WhatsApp (pedido do usuário em 08/12/2026), só no registro da execução.
const TENTATIVAS_RELOGIO = [
  { nome: 'porta 9090', pre: 'https://', porta: ':9090' },
  { nome: 'porta 8090', pre: 'http://', porta: ':8090' },
  { nome: 'porta 8090 (https)', pre: 'https://', porta: ':8090' },
  { nome: 'porta 80', pre: 'http://', porta: '' },
  { nome: 'sem porta', pre: 'https://', porta: '' }
];
// IP que não responde nada demora ~50 s por porta (~250 s por loja com 5 tentativas) e o Google corta a
// execução aos 6 min: depois de 100 s não começa loja nova (as que faltaram ficam para o próximo horário).
const LIMITE_TESTE_MS = 100 * 1000;

function preencherRelogios(avisarSemRelogio, tentativas) {
  tentativas = tentativas || TENTATIVAS_RELOGIO;
  const sh = SpreadsheetApp.getActive().getSheetByName(ABA_LOJAS);
  if (!sh) return;
  const dados = sh.getDataRange().getValues();
  const col = dados[0].findIndex(c => norm_(c) === 'relógio de ponto' || norm_(c) === 'relogio de ponto');
  if (col < 0) return;
  const achados = [], sem = [], adiadas = [], inicio = Date.now();
  // Teste da loja nova: a cliente recebe o link só se o relógio respondeu; se não respondeu, só o WHATS_AVISO sabe.
  const novas = avisarSemRelogio === true ? JSON.parse(PropertiesService.getScriptProperties().getProperty('LOJAS_NOVAS') || '[]') : [];
  const novasOk = [], novasSem = [];
  for (let i = dados.length - 1; i >= 1; i--) {  // de baixo para cima: a loja nova é testada primeiro
    if (String(dados[i][col] || '').trim()) continue;
    const ip = String(dados[i][C_TARDE] || dados[i][C_MANHA] || '').trim();
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) continue;
    if (Date.now() - inicio > LIMITE_TESTE_MS) { adiadas.push(dados[i][1]); continue; }
    const t = tentativas.find(x => ehRelogio_(ip, x));
    if (!t) {
      sem.push(dados[i][1]);
      if (novas.includes(dados[i][1])) novasSem.push(`🏪 ${dados[i][1]}\n🌐 IP: ${ip}`);
      continue;
    }
    // Porta 80 precisa do http:// escrito; nos outros o texto fica sem o https:// (como os links antigos).
    const url = t.pre + ip + t.porta + '/#page=login';
    const texto = t.pre === 'http://' ? url : ip + t.porta + '/#page=login';
    sh.getRange(i + 1, col + 1).setRichTextValue(SpreadsheetApp.newRichTextValue().setText(texto).setLinkUrl(url).build());
    achados.push(`🏪 ${dados[i][1]} (${t.nome})\n${url}`);
    if (novas.includes(dados[i][1])) novasOk.push(`🏪 *${dados[i][1]}*\n${url}`);
  }
  let texto = achados.length ? `⏰ *Relógio de ponto encontrado:*\n\n${achados.join('\n\n')}` : '';
  if (sem.length || adiadas.length) console.log('Sem relógio: ' + sem.join(', ') + ' | Não testadas: ' + adiadas.join(', '));
  if (texto) avisarWhats_(texto);
  if (avisarSemRelogio === true) {
    const p = PropertiesService.getScriptProperties();
    const resto = novas.filter(l => adiadas.includes(l));  // não deu tempo: fica para o próximo teste de loja nova
    if (resto.length) p.setProperty('LOJAS_NOVAS', JSON.stringify(resto)); else p.deleteProperty('LOJAS_NOVAS');
    if (novasSem.length) avisarWhats_(`⚠️ *Loja nova sem acesso ao relógio*\n\n${novasSem.join('\n\n')}\n\nTestei ${TENTATIVAS_RELOGIO.map(x => x.nome).join(', ')} e não respondeu. A cliente NÃO foi avisada.`);
    if (novasOk.length) avisarClienteLojaNova_(novasOk);
  }
}

// Guarda a loja nova para o teste do relógio (o aviso à cliente e o de "sem acesso" valem só para elas).
function marcarLojaNova_(loja) {
  const p = PropertiesService.getScriptProperties();
  const lista = JSON.parse(p.getProperty('LOJAS_NOVAS') || '[]');
  if (!lista.includes(loja)) lista.push(loja);
  p.setProperty('LOJAS_NOVAS', JSON.stringify(lista));
}

// Feriados (dia/mês): nacionais + 9 de julho (estado de SP). A Sexta-feira Santa é calculada em ehDiaUtil_.
// Outros (municipais, emendas, Carnaval): propriedade FERIADOS_EXTRA, ex. "19/03, 24/12, 09/02/2027".
const FERIADOS = ['01/01', '21/04', '01/05', '09/07', '07/09', '12/10', '02/11', '15/11', '20/11', '25/12'];

// A cliente só trabalha de segunda a sexta: falso em sábado, domingo e feriado.
function ehDiaUtil_(data) {
  const [d, m, a] = Utilities.formatDate(data, FUSO, 'dd/MM/yyyy').split('/').map(Number);
  const dia = new Date(Date.UTC(a, m - 1, d));
  if (dia.getUTCDay() === 0 || dia.getUTCDay() === 6) return false;
  const dois = n => String(n).padStart(2, '0');
  const curto = dois(d) + '/' + dois(m);
  const extra = String(PropertiesService.getScriptProperties().getProperty('FERIADOS_EXTRA') || '').split(/[,;\s]+/);
  if (FERIADOS.includes(curto) || extra.includes(curto) || extra.includes(curto + '/' + a)) return false;
  // Páscoa (Meeus, vale de 1900 a 2099); a Sexta-feira Santa é 2 dias antes
  const x = (19 * (a % 19) + 24) % 30;
  const y = (2 * (a % 4) + 4 * (a % 7) + 6 * x + 5) % 7;
  let pascoa = 22 + x + y;  // contado a partir de 1º de março
  if (pascoa === 57 || (pascoa === 56 && x === 28 && a % 19 > 10)) pascoa -= 7;
  return dia.getTime() !== Date.UTC(a, 2, pascoa - 2);
}

// Quem recebe: WHATS_CLIENTE e NOME_CLIENTE aceitam várias pessoas separadas por ";", na mesma ordem
// (ex.: 5511900000001;5511900000002 e Ana;Bia).
function clientes_() {
  const p = PropertiesService.getScriptProperties();
  const nomes = String(p.getProperty('NOME_CLIENTE') || '').split(';').map(n => n.trim());
  return String(p.getProperty('WHATS_CLIENTE') || '').split(';')
    .map((n, i) => ({ numero: n.replace(/\D/g, ''), nome: nomes[i] || '' })).filter(c => c.numero);
}

// {nome} no texto vira ", Fulana" (ou nada, se a pessoa não tiver nome cadastrado).
function comNome_(texto, nome) {
  return texto.replace('{nome}', () => nome ? ', ' + nome : '');
}

// Todo envio para as clientes passa por aqui: a mesma mensagem para cada uma, com o nome dela. Fora de dia útil não manda
// nada: a mensagem diária do próximo dia útil leva os links de todas as lojas, já com o que mudou na folga.
// Se falhar para uma, a outra recebe e o WHATS_AVISO fica sabendo.
function enviarCliente_(texto) {
  if (!ehDiaUtil_(new Date())) return false;
  const lista = clientes_();
  const falhou = lista.filter(c => !enviarWhats_(c.numero, comNome_(texto, c.nome)));
  if (falhou.length) avisarWhats_(`⚠️ *A mensagem dos relógios não saiu para:* ${falhou.map(c => c.nome || 'cliente sem nome').join(', ')}`);
  return falhou.length < lista.length;
}

// Loja nova com o relógio respondendo: manda o link para a cliente (WHATS_CLIENTE).
function avisarClienteLojaNova_(lojas) {
  if (!clientes_().length) return;
  const h = Number(Utilities.formatDate(new Date(), FUSO, 'H'));
  const oi = h < 12 ? '☀️ Bom dia' : h < 18 ? '🌤️ Boa tarde' : '🌙 Boa noite';
  const frase = lojas.length === 1
    ? 'Chegou uma loja nova! Segue o link do relógio de ponto, já testado e funcionando:'
    : 'Chegaram lojas novas! Seguem os links dos relógios de ponto, já testados e funcionando:';
  enviarCliente_(`${oi}{nome}! 😊\n\n${frase}\n\n${lojas.join('\n\n')}\n\nQualquer dúvida, é só chamar! 📲`);
}

// Testa um endereço do relógio (t = item de TENTATIVAS_RELOGIO). O relógio usa certificado próprio
// (por isso validateHttpsCertificates: false).
function ehRelogio_(ip, t) {
  const url = t.pre + ip + t.porta + '/';
  try {
    const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, validateHttpsCertificates: false });
    return r.getResponseCode() === 200 && /Control iD/i.test(r.getContentText('ISO-8859-1'));
  } catch (e) {
    // Em https os relógios Control iD fecham a conexão no meio para o Google ("Erro de SSL"), com ou sem
    // porta: isso conta como relógio. "Endereço não disponível" = não tem nada nessa porta.
    console.log('Relógio ' + url + ': ' + e);
    return t.pre === 'https://' && /SSL/i.test(String(e));
  }
}

// Loja nova (ou IP novo numa loja sem link): agenda o teste do relógio para daqui a ~1 min. Fica fora do
// doPost porque o teste das 3 portas pode demorar mais do que o app espera pela resposta.
function agendarTesteRelogio_() {
  try {
    if (ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'testarRelogioLojaNova')) return;
    ScriptApp.newTrigger('testarRelogioLojaNova').timeBased().after(60 * 1000).create();
  } catch (e) {
    registrarAviso_('não agendou o teste do relógio: ' + e, '');
  }
}

// IP novo: guarda a loja para o teste do link novo. cliente = true: a mensagem diária de hoje já saiu, então a
// cliente precisa receber o link novo à parte (antes disso a própria mensagem diária já leva o link trocado).
function marcarLojaMudou_(telefone, loja) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const p = PropertiesService.getScriptProperties();
    const agora = new Date();
    const jaSaiu = p.getProperty('CLIENTE_ENVIO_DIA') === Utilities.formatDate(agora, FUSO, 'dd/MM/yyyy') ||
      Number(Utilities.formatDate(agora, FUSO, 'H')) >= 10;
    const lista = JSON.parse(p.getProperty('LOJAS_MUDARAM') || '[]').filter(x => !(x.telefone === String(telefone) && x.loja === String(loja)));
    lista.push({ telefone: String(telefone), loja: String(loja), cliente: jaSaiu });
    p.setProperty('LOJAS_MUDARAM', JSON.stringify(lista));
  } finally {
    lock.releaseLock();
  }
}

function pegarLojasMudaram_() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const p = PropertiesService.getScriptProperties();
    const lista = JSON.parse(p.getProperty('LOJAS_MUDARAM') || '[]');
    p.deleteProperty('LOJAS_MUDARAM');
    return lista;
  } finally {
    lock.releaseLock();
  }
}

// O link do relógio responde? (mesma conferência de ehRelogio_, com o endereço que está na planilha)
function linkResponde_(url) {
  const m = String(url).match(/^(https?:\/\/)([^\/:]+)(:\d+)?/i);
  return !!m && ehRelogio_(m[2], { pre: m[1].toLowerCase(), porta: m[3] || '' });
}

// Lojas que mudaram de IP: testa o link novo. Responde -> cliente recebe só os links que mudaram; não responde
// (2 tentativas) -> só o WHATS_AVISO sabe. Loja sem link na planilha: nada. simular = true: só devolve os textos.
function testarLojasMudaram_(lista, simular) {
  if (!lista.length) return;
  const sh = SpreadsheetApp.getActive().getSheetByName(ABA_LOJAS);
  if (!sh) return;
  const dados = sh.getDataRange().getValues();
  const col = dados[0].findIndex(c => norm_(c) === 'relógio de ponto' || norm_(c) === 'relogio de ponto');
  if (col < 0) return;
  const bons = [], ruins = [];
  let atualizados = 0;  // lojas que estavam em "ainda não atualizaram o IP" na mensagem diária
  lista.forEach(x => {
    const r = dados.slice(1).find(l => norm_(l[0]) === norm_(x.telefone) && norm_(l[1]) === norm_(x.loja));
    const link = r ? String(r[col] || '').trim() : '';
    if (!link) return;
    const url = /^https?:\/\//i.test(link) ? link : 'https://' + link;
    let ok = linkResponde_(url);
    if (!ok) { Utilities.sleep(15000); ok = linkResponde_(url); }  // o relógio pode demorar a voltar depois da queda
    if (!ok) ruins.push(`🏪 ${x.loja}\n⏰ ${url}`);
    else if (x.cliente) { bons.push(`🏪 *${x.loja}*\n${url}`); if (ehPendenteCliente_(x.telefone, x.loja)) atualizados++; }
  });
  const h = Number(Utilities.formatDate(new Date(), FUSO, 'H'));
  const oi = h < 12 ? '☀️ Bom dia' : h < 18 ? '🌤️ Boa tarde' : '🌙 Boa noite';
  const frase = atualizados === bons.length
    ? (bons.length === 1 ? 'Esta loja acabou de atualizar o IP. Segue o link do relógio de ponto, já testado e funcionando:'
      : 'Estas lojas acabaram de atualizar o IP. Seguem os links dos relógios de ponto, já testados e funcionando:')
    : bons.length === 1
    ? 'O link do relógio de ponto desta loja mudou. Segue o novo, já testado e funcionando:'
    : 'Os links dos relógios de ponto destas lojas mudaram. Seguem os novos, já testados e funcionando:';
  const textoCliente = bons.length ? `${oi}{nome}! 😊\n\n${frase}\n\n${bons.join('\n\n')}\n\nQualquer dúvida, é só chamar! 📲` : '';
  const textoDono = ruins.length ? `⚠️ *O IP mudou e o relógio não respondeu*\n\n${ruins.join('\n\n')}\n\nA cliente NÃO foi avisada.` : '';
  if (simular) return { textoCliente, textoDono };
  if (textoCliente && enviarCliente_(textoCliente)) tirarPendentesCliente_(lista.filter(x => x.cliente && bons.some(b => b.startsWith(`🏪 *${x.loja}*\n`))));
  if (textoDono) avisarWhats_(textoDono);
}

// Chamada pelo acionador de uma vez só (apaga o próprio acionador e testa as lojas que mudaram de IP e as sem link).
function testarRelogioLojaNova() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'testarRelogioLojaNova').forEach(t => ScriptApp.deleteTrigger(t));
  const mudaram = pegarLojasMudaram_();
  // Com link: testa antes (preencherRelogios pode demorar minutos). Sem link: depois, se preencherRelogios achar um.
  const comLink = mudaram.filter(x => temLinkRelogio_(x));
  testarLojasMudaram_(comLink);
  preencherRelogios(true);
  testarLojasMudaram_(mudaram.filter(x => !comLink.includes(x)));
}

function temLinkRelogio_(x) {
  const dados = SpreadsheetApp.getActive().getSheetByName(ABA_LOJAS).getDataRange().getValues();
  const col = dados[0].findIndex(c => norm_(c) === 'relógio de ponto' || norm_(c) === 'relogio de ponto');
  return col >= 0 && dados.slice(1).some(l => norm_(l[0]) === norm_(x.telefone) && norm_(l[1]) === norm_(x.loja) && String(l[col] || '').trim() !== '');
}

// Mensagem diária para a CLIENTE: UMA mensagem com o link do relógio de todas as lojas que têm link
// (só nome da loja e link; sem telefone, IP ou lojas sem envio, que continuam indo só para o WHATS_AVISO).
// Destino na propriedade WHATS_CLIENTE (número com 55 + DDD, ou ID do grupo 120363…; várias pessoas: ver clientes_).
// Lojas que ficaram de fora da mensagem diária de hoje (o link não respondeu): PENDENTES_CLIENTE = {dia, lojas: [{telefone, loja}]}.
function pendentesCliente_() {
  const p = JSON.parse(PropertiesService.getScriptProperties().getProperty('PENDENTES_CLIENTE') || '{}');
  return p.dia === Utilities.formatDate(new Date(), FUSO, 'dd/MM/yyyy') ? (p.lojas || []) : [];
}

function ehPendenteCliente_(telefone, loja) {
  return pendentesCliente_().some(x => norm_(x.telefone) === norm_(telefone) && norm_(x.loja) === norm_(loja));
}

function tirarPendentesCliente_(lojas) {
  if (!lojas.length) return;
  const resto = pendentesCliente_().filter(x => !lojas.some(l => norm_(l.telefone) === norm_(x.telefone) && norm_(l.loja) === norm_(x.loja)));
  PropertiesService.getScriptProperties().setProperty('PENDENTES_CLIENTE',
    JSON.stringify({ dia: Utilities.formatDate(new Date(), FUSO, 'dd/MM/yyyy'), lojas: resto }));
}

// Mensagem diária: testa o link de cada loja na hora. Responde -> vai com o link (mesmo sem o IP de hoje). Não responde
// (2 tentativas) -> fica de fora e entra no aviso "ainda não atualizaram o IP"; o link vai depois, quando a loja mandar o IP
// (doPost + testarLojasMudaram_). Devolve {texto, pendentes}.
function mensagemRelogios_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(ABA_LOJAS);
  if (!sh) return '';
  const dados = sh.getDataRange().getValues();
  const col = dados[0].findIndex(c => norm_(c) === 'relógio de ponto' || norm_(c) === 'relogio de ponto');
  if (col < 0) return '';
  const lojas = [], diaHoje = Utilities.formatDate(new Date(), FUSO, 'dd/MM/yyyy');
  for (let i = 1; i < dados.length; i++) {
    const loja = String(dados[i][1] || '').trim();
    const link = String(dados[i][col] || '').trim();
    if (!loja || !link) continue;
    lojas.push({ telefone: String(dados[i][0]), loja, url: /^https?:\/\//i.test(link) ? link : 'https://' + link, hoje: dia_(dados[i][C_DATA]) === diaHoje });
  }
  if (!lojas.length) return { texto: '', pendentes: [] };
  const inicio = Date.now();
  // Relógio desligado leva ~50 s para dar erro e a execução para em 6 min (em 21/12/2026 a mensagem não saiu): depois de
  // 4 min não testa mais. As que faltaram valem pelo IP: enviou hoje -> vai com o link; não enviou -> fica no aviso.
  // Quem enviou o IP hoje é testado primeiro.
  const tempo = () => Date.now() - inicio < 240000;
  const ordem = lojas.filter(x => x.hoje).concat(lojas.filter(x => !x.hoje));
  ordem.forEach(x => { x.ok = tempo() ? linkResponde_(x.url) : x.hoje; });
  if (lojas.some(x => !x.ok) && Date.now() - inicio < 180000) {  // o relógio pode estar voltando: 2ª tentativa
    Utilities.sleep(15000);
    ordem.filter(x => !x.ok).forEach(x => { if (tempo()) x.ok = linkResponde_(x.url); });
  }
  const bons = lojas.filter(x => x.ok), pendentes = lojas.filter(x => !x.ok);
  const hoje = Utilities.formatDate(new Date(), FUSO, 'dd/MM/yyyy');
  let texto = `${saudacaoCliente_()}\n\n⏰ *Relógios de ponto — ${hoje}*\n\n${bons.map(x => `🏪 *${x.loja}*\n${x.url}`).join('\n\n')}`;
  if (pendentes.length) {
    texto += `\n\n⏳ *${pendentes.length === 1 ? 'Esta loja ainda não atualizou' : 'Estas lojas ainda não atualizaram'} o IP hoje:*\n` +
      pendentes.map(x => `🏪 ${x.loja}`).join('\n') +
      `\n\nAssim que ${pendentes.length === 1 ? 'ela atualizar' : 'cada uma atualizar'}, envio o link por aqui. 📲`;
  }
  return { texto, pendentes: pendentes.map(x => ({ telefone: x.telefone, loja: x.loja })) };
}

// Cumprimento da mensagem da cliente: 7 versões em rodízio (uma por dia; dois dias seguidos nunca repetem).
// A 1ª é o texto do usuário (09/12/2026). {oi} = "Bom dia, <nome de cada cliente>". Nunca prometer nada nem inventar dado.
const CUMPRIMENTOS_CLIENTE = [
  ["{oi}! Tudo bem? 😊","Espero que esteja tudo ótimo por aí!","Estou passando para compartilhar os links dos relógios de ponto referentes ao dia de hoje.","Qualquer dúvida ou necessidade, fico à disposição. É só chamar! 📲","Conte sempre conosco! 🤝"],
  ["{oi}! Como vai? 😊","Desejo um ótimo dia por aí!","Seguem abaixo os links dos relógios de ponto de hoje.","Se precisar de algo, é só me chamar! 📲","Um abraço! 🤝"],
  ["{oi}! Tudo certo por aí? 😄","Passando rapidinho para enviar os links dos relógios de ponto de hoje.","Qualquer coisa, estou à disposição! 📲","Bom trabalho! 💪"],
  ["{oi}! 😊","Espero que seu dia esteja sendo tranquilo!","Aqui estão os links atualizados dos relógios de ponto.","Precisando, é só falar comigo! 📲","Conte com a gente! 🤝"],
  ["{oi}! Tudo bem com você? 🌟","Como combinado, seguem os links dos relógios de ponto de hoje.","Se surgir qualquer dúvida, estou por aqui! 📲","Ótimo trabalho! 😊"],
  ["{oi}! Como estão as coisas por aí? 😊","Já deixei prontinhos os links dos relógios de ponto de hoje, logo abaixo.","Qualquer necessidade, me avise! 📲","Abraços e bom trabalho! 🤝"],
  ["{oi}! 😊","Aqui estão, como todo dia, os links atualizados dos relógios de ponto.","Estou à disposição para o que precisar! 📲","Conte sempre comigo! 🤝"]
];

function saudacaoCliente_() {
  const agora = new Date();
  const h = Number(Utilities.formatDate(agora, FUSO, 'H'));
  const oi = h < 12 ? '☀️ Bom dia' : h < 18 ? '🌤️ Boa tarde' : '🌙 Boa noite';
  const dia = Math.floor((agora.getTime() - 3 * 3600000) / 86400000);  // dia de Brasília
  const v = CUMPRIMENTOS_CLIENTE[dia % CUMPRIMENTOS_CLIENTE.length];
  return v.join(String.fromCharCode(10).repeat(2)).replace('{oi}', oi + '{nome}');
}

function enviarRelogiosCliente() {
  const p = PropertiesService.getScriptProperties();
  if (!ehDiaUtil_(new Date())) return;  // antes do teste dos links, que demora
  const m = mensagemRelogios_();
  if (m.texto && enviarCliente_(m.texto)) {
    const dia = Utilities.formatDate(new Date(), FUSO, 'dd/MM/yyyy');
    p.setProperty('CLIENTE_ENVIO_DIA', dia);
    p.setProperty('PENDENTES_CLIENTE', JSON.stringify({ dia, lojas: m.pendentes }));
    if (m.pendentes.length) avisarWhats_(`⏳ *Mensagem da cliente enviada sem ${m.pendentes.length} loja(s)* (relógio não respondeu):\n\n${m.pendentes.map(x => '🏪 ' + x.loja).join('\n')}\n\nO link vai para ela quando a loja mandar o IP e o relógio responder.`);
  }
}

// Rode no editor uma vez: envio para a cliente por volta das 9h30 (o Google escolhe o minuto entre 9h15 e 9h45). O acionador
// roda todo dia, mas enviarCliente_ só manda em dia útil.
function ligarEnvioCliente() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'enviarRelogiosCliente').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('enviarRelogiosCliente').timeBased().atHour(9).nearMinute(30).everyDays(1).inTimezone(FUSO).create();
}

// Rode no editor para parar o envio diário para a cliente.
function desligarEnvioCliente() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'enviarRelogiosCliente').forEach(t => ScriptApp.deleteTrigger(t));
}

// Resumo no WhatsApp (acionadores das 10h e 16h, criados por criarAcionadores): diz se alguma loja mudou de IP hoje
// (com o link do relógio) ou que não houve alteração, e quais lojas ainda não enviaram o IP neste turno.
function resumoDiario() {
  const sh = SpreadsheetApp.getActive().getSheetByName(ABA_LOJAS);
  if (!sh) return;
  const dados = sh.getDataRange().getValues();
  const col = dados[0].findIndex(c => norm_(c) === 'relógio de ponto' || norm_(c) === 'relogio de ponto');
  const agora = new Date();
  const hoje = Utilities.formatDate(agora, FUSO, 'dd/MM/yyyy');
  const manha = Number(Utilities.formatDate(agora, FUSO, 'H')) < 12;
  const mudaram = [], faltam = [];
  let total = 0;
  for (let i = 1; i < dados.length; i++) {
    const r = dados[i];
    if (!String(r[1] || '').trim()) continue;
    total++;
    const enviou = dia_(r[C_DATA]) === hoje && String((manha ? r[C_MANHA] : r[C_TARDE]) || '').trim() !== '';
    if (!enviou) faltam.push(r[1]);
    if (dia_(r[C_MUDOU]) === hoje) {
      const link = col < 0 ? '' : String(r[col] || '').trim();
      const url = !link ? '' : (/^https?:\/\//i.test(link) ? link : 'https://' + link);
      mudaram.push(`🏪 ${r[1]}\n🌐 IP novo: ${String(r[C_TARDE] || r[C_MANHA] || '')} (antes ${r[C_IP_ANT] || '—'})` + (url ? `\n⏰ ${url}` : ''));
    }
  }
  let texto = `📋 *IP Lojas — ${hoje} (${manha ? 'manhã' : 'tarde'})*\n`;
  texto += mudaram.length ? `🔄 *${mudaram.length} loja(s) mudaram de IP hoje:*\n\n${mudaram.join('\n\n')}\n` : '✅ Nenhuma loja mudou de IP hoje.\n';
  texto += `\n📶 Enviaram o IP: ${total - faltam.length} de ${total}`;
  if (faltam.length) texto += `\n⚠️ Ainda sem envio: ${faltam.join(', ')}`;
  avisarWhats_(texto);
}

// Rode UMA vez no editor (Executar > criarAcionadores): agenda preencherRelogios e resumoDiario às 10h e 16h.
function criarAcionadores() {
  const fs = ['preencherRelogios', 'resumoDiario'];
  ScriptApp.getProjectTriggers().filter(t => fs.includes(t.getHandlerFunction())).forEach(t => ScriptApp.deleteTrigger(t));
  fs.forEach(f => [10, 16].forEach(h => ScriptApp.newTrigger(f).timeBased().atHour(h).everyDays(1).inTimezone(FUSO).create()));
}

// Rode no editor se o Google pedir permissão de novo (abre a janela de autorização com todas as permissões).
function autorizar() {
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  UrlFetchApp.fetch('https://www.google.com', { muteHttpExceptions: true });
}

// Rode no editor: manda ao WHATS_AVISO uma mensagem por loja que tem link do Relógio de Ponto (mesmo formato do aviso).
function enviarTodosRelogios() {
  const sh = SpreadsheetApp.getActive().getSheetByName(ABA_LOJAS);
  const dados = sh.getDataRange().getValues();
  const col = dados[0].findIndex(c => norm_(c) === 'relógio de ponto' || norm_(c) === 'relogio de ponto');
  if (col < 0) return;
  let n = 0;
  for (let i = 1; i < dados.length; i++) {
    const r = dados[i];
    const link = String(r[col] || '').trim();
    if (!link) continue;
    const url = /^https?:\/\//i.test(link) ? link : 'https://' + link;
    const ip = String(r[C_TARDE] || r[C_MANHA] || '').trim();
    const antes = String(r[C_IP_ANT] || '').trim() || '—';
    const ok = avisarWhats_(`🔄 *IP da loja mudou*\n🏪 ${r[1]}\n📞 ${r[0]}\n🌐 IP novo: ${ip} (antes ${antes})\n\n⏰ *Relógio de ponto:*\n${url}`);
    if (ok) n++;
    Utilities.sleep(2000);
  }
  console.log('Mensagens enviadas: ' + n);
}

function norm_(s) { return String(s).trim().toLowerCase(); }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Bot gratuito da Mineradora DoValle — WhatsApp Cloud API (Meta)
// Número principal = só direcionamento. Cada setor tem seu próprio WhatsApp.
// Fluxo: cliente manda "oi" -> bot mostra lista com os 7 setores
//        -> cliente escolhe -> bot envia botão com o NOME do setor
//        -> botão abre direto o WhatsApp daquele setor (wa.me)

const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// --- Carrega .env (local) sem depender de pacote extra ---
// Em produção (Render) as variáveis vêm do painel, não do arquivo.
try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    for (const linha of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const m = linha.trim().match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
  }
} catch (e) { /* sem .env, segue com as variáveis de ambiente */ }

const app = express();
const PORT = process.env.PORT || 3000;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN || '';
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID || '';
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || 'dovalle-verificar';
const APP_SECRET = process.env.APP_SECRET || ''; // opcional, mas recomendado

// Guarda o corpo bruto para verificar a assinatura da Meta (X-Hub-Signature-256)
app.use(express.json({
  verify: (req, _res, buf) => { req.rawBody = buf; },
}));

// ---------------------------------------------------------------------------
// Setores — cada um com seu número (não centralizar)
// ---------------------------------------------------------------------------
function linkSetor(numeroWa) {
  return `https://wa.me/${numeroWa}`;
}

const SETORES = [
  { numero: '1', id: 'setor_almoxarifado', nome: 'Almoxarifado', emoji: '📦', telefone: '(11) 96120-2582', wa: '5511961202582', palavras: ['almox', 'almoxarifado', 'estoque', 'material'] },
  { numero: '2', id: 'setor_comercial',   nome: 'Comercial',    emoji: '💼', telefone: '(11) 91313-2665', wa: '5511913132665', palavras: ['comercial', 'parceria', 'contrato'] },
  { numero: '3', id: 'setor_financeiro',  nome: 'Financeiro',   emoji: '🏦', telefone: '(11) 98966-2213', wa: '5511989662213', palavras: ['financeiro', 'pagamento', 'boleto', 'cobrança', 'cobranca'] },
  { numero: '4', id: 'setor_rh',          nome: 'RH',           emoji: '👥', telefone: '(11) 98962-8702', wa: '5511989628702', palavras: ['rh', 'recursos humanos', 'vaga', 'emprego', 'curriculo', 'currículo'] },
  { numero: '5', id: 'setor_faturamento', nome: 'Faturamento',  emoji: '🧾', telefone: '(11) 94576-8698', wa: '5511945768698', palavras: ['faturamento', 'nota fiscal', 'fatura', 'nfe'] },
  { numero: '6', id: 'setor_vendas',      nome: 'Vendas',       emoji: '📈', telefone: '(11) 92787-0408', wa: '5511927870408', palavras: ['vendas', 'venda', 'comprar', 'pedido', 'orçamento', 'orcamento', 'preço', 'preco'] },
  { numero: '7', id: 'setor_expedicao',  nome: 'Expedição',    emoji: '🚚', telefone: '(11) 98916-9993', wa: '5511989169993', palavras: ['expedicao', 'expedição', 'entrega', 'envio', 'carregamento', 'despacho'] },
];
for (const s of SETORES) s.link = linkSetor(s.wa);

// ---------------------------------------------------------------------------
// Contagem por setor — para o Dovalle acompanhar se os clientes estão
// conseguindo se comunicar. Conta quantas vezes cada setor foi escolhido
// (lista, botão, número 1-6 ou nome digitado) e quantas vezes a lista foi
// enviada. NÃO conta conversas dentro do WhatsApp do setor: quando o
// cliente toca no botão e fala com o setor, essa conversa é fora do bot e
// o bot não vê se ele mandou a mensagem ou não. Persiste em contagem.json
// (só números, nenhum telefone nem conteúdo de mensagem).
// Ver em: GET /contagem
// ---------------------------------------------------------------------------
const CONTAGEM_PATH = path.join(__dirname, 'contagem.json');
const contagem = {
  listas_enviadas: 0,
  escolhas_totais: 0,
  por_setor: Object.fromEntries(SETORES.map(s => [s.nome, 0])),
  nao_entendeu: 0,
};
try {
  if (fs.existsSync(CONTAGEM_PATH)) {
    const salvo = JSON.parse(fs.readFileSync(CONTAGEM_PATH, 'utf8'));
    if (salvo && typeof salvo === 'object') {
      if (typeof salvo.listas_enviadas === 'number') contagem.listas_enviadas = salvo.listas_enviadas;
      if (typeof salvo.escolhas_totais === 'number') contagem.escolhas_totais = salvo.escolhas_totais;
      if (typeof salvo.nao_entendeu === 'number') contagem.nao_entendeu = salvo.nao_entendeu;
      if (salvo.por_setor && typeof salvo.por_setor === 'object') {
        for (const s of SETORES) {
          if (typeof salvo.por_setor[s.nome] === 'number') contagem.por_setor[s.nome] = salvo.por_setor[s.nome];
        }
      }
    }
  }
} catch (e) { /* contagem corrompida ou ilegível: recomeça do zero */ }

function salvarContagem() {
  try {
    fs.writeFileSync(CONTAGEM_PATH, JSON.stringify({ ...contagem, atualizado_em: new Date().toISOString() }, null, 2));
  } catch (e) { console.error('[contagem] Não consegui salvar contagem.json:', e.message); }
}

function registrarEscolhaSetor(setor) {
  contagem.por_setor[setor.nome] = (contagem.por_setor[setor.nome] || 0) + 1;
  contagem.escolhas_totais += 1;
  salvarContagem();
  console.log(`[contagem] Setor escolhido: ${setor.nome} — total ${setor.nome}: ${contagem.por_setor[setor.nome]}, escolhas no total: ${contagem.escolhas_totais}`);
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
function normalizar(texto) {
  return (texto || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // tira acentos: "olá" -> "ola"
    .trim();
}

// Acha o setor por: id da lista/botão, número 1-6, ou nome/palavra digitada
function acharSetor(textoOriginal, idInterativo) {
  const texto = normalizar(textoOriginal);
  if (idInterativo) {
    const porId = SETORES.find(s => s.id === idInterativo);
    if (porId) return porId;
  }
  if (/^[1-7]$/.test(texto)) return SETORES.find(s => s.numero === texto);
  for (const s of SETORES) {
    if (texto === normalizar(s.nome)) return s;
    if (s.palavras.some(p => texto.includes(normalizar(p)))) return s;
  }
  return null;
}

const SAUDACOES = ['oi', 'ola', 'bom dia', 'boa tarde', 'boa noite', 'menu', 'setores', 'atendimento', 'ajuda', 'inicio', 'começo', 'comeco'];

// ---------------------------------------------------------------------------
// Envio para a API da Meta
// ---------------------------------------------------------------------------
async function enviarWhatsApp(payload) {
  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
    console.error('[ERRO] Falta WHATSAPP_TOKEN ou PHONE_NUMBER_ID no ambiente.');
    return null;
  }
  const url = `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) console.error('[ERRO Meta]', res.status, JSON.stringify(dados));
  return dados;
}

// 1) Lista com os 7 setores (layout original, sem imagem)
async function enviarListaSetores(para) {
  await enviarWhatsApp({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: para,
    type: 'interactive',
    interactive: {
      type: 'list',
      header: { type: 'text', text: 'Mineradora DoValle ⛏️' },
      body: {
        text: 'Olá! Você entrou em contato com a *Mineradora DoValle*.\n\nPara agilizar seu atendimento, escolha o setor desejado:',
      },
      footer: { text: 'Número só para direcionamento.' },
      action: {
        button: 'Ver setores',
        sections: [{
          title: 'Setores',
          rows: SETORES.map(s => ({
            id: s.id,
            title: `${s.emoji} ${s.nome}`,
            description: `Abrir o WhatsApp do setor ${s.nome}`,
          })),
        }],
      },
    },
  });
  // Logo abaixo da lista, só o botão de localização
  return enviarBotaoLocalizacao(para);
}

// 2) Botão com o NOME do setor — abre direto o WhatsApp daquele setor
async function enviarBotaoSetor(para, setor) {
  return enviarWhatsApp({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: para,
    type: 'interactive',
    interactive: {
      type: 'cta_url',
      header: { type: 'text', text: `${setor.emoji} ${setor.nome}` },
      body: {
        text: `Toque no botão abaixo para abrir o WhatsApp do setor ${setor.nome}.`,
      },
      action: {
        name: 'cta_url',
        parameters: {
          display_text: setor.nome, // botão com o nome do setor, não o link/número
          url: setor.link,          // https://wa.me/55... (sem mensagem pré-preenchida)
        },
      },
    },
  });
}

// Botão de localização — abre o Google Maps da Pedreira Dovalle
async function enviarBotaoLocalizacao(para) {
  return enviarWhatsApp({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: para,
    type: 'interactive',
    interactive: {
      type: 'cta_url',
      body: {
        text: '\u200b',
      },
      action: {
        name: 'cta_url',
        parameters: {
          display_text: '📍 Localização',
          url: 'https://www.google.com/maps/dir/?api=1&destination=-23.358677,-46.205493&travelmode=driving',
        },
      },
    },
  });
}

async function enviarTexto(para, texto) {
  return enviarWhatsApp({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: para,
    type: 'text',
    text: { preview_url: true, body: texto },
  });
}

// ---------------------------------------------------------------------------
// Rotas
// ---------------------------------------------------------------------------
app.get('/', (_req, res) => res.send('Bot Mineradora DoValle — WhatsApp Cloud API no ar. Use /webhook para a Meta.'));

// Faixa verde com o logo (cabeçalho da lista no WhatsApp)
app.get('/faixa.jpg', (_req, res) => res.sendFile(path.join(__dirname, 'faixa.jpg')));

// Contagem por setor (só números, nenhum telefone nem mensagem): GET /contagem
app.get('/contagem', (_req, res) => {
  res.json({ ...contagem, atualizado_em: new Date().toISOString() });
});

// Resultado do encerramento do usuário expedicao no servidor:
// o script do servidor faz POST /logoff-expedicao com { resultado, detalhe }
// e a jarvis lê o último resultado em GET /logoff-expedicao.
let ultimoLogoff = null;
app.post('/logoff-expedicao', (req, res) => {
  const { resultado, detalhe } = req.body || {};
  if (!['ENCERRADO', 'NAO_LOGADO', 'ERRO'].includes(resultado)) return res.sendStatus(400);
  ultimoLogoff = { resultado, detalhe: String(detalhe || ''), recebido_em: new Date().toISOString() };
  console.log('[logoff]', ultimoLogoff);
});
app.get('/logoff-expedicao', (_req, res) => res.json(ultimoLogoff || { resultado: null }));

// Varredura de equipamentos da rede interna, feita pelo servidor:
// POST /rede-scan com { equipamentos: [{ ip, mac, nome }] }, GET lê a última.
let ultimoScan = null;
app.post('/rede-scan', (req, res) => {
  const equipamentos = req.body && req.body.equipamentos;
  if (!Array.isArray(equipamentos)) return res.sendStatus(400);
  ultimoScan = { equipamentos, recebido_em: new Date().toISOString() };
  console.log('[rede-scan]', equipamentos.length, 'equipamentos');
  res.sendStatus(200);
});
app.get('/rede-scan', (_req, res) => res.json(ultimoScan || { equipamentos: null }));

// Verificação do webhook pela Meta (GET /webhook?hub.mode=subscribe&hub.verify_token=...&hub.challenge=...)
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    console.log('[webhook] Verificado pela Meta.');
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// Recebimento de mensagens da Meta
app.post('/webhook', async (req, res) => {
  // Responde 200 rápido para a Meta não reenviar; processa em seguida.
  res.sendStatus(200);

  try {
    // Verifica assinatura, se APP_SECRET estiver configurado
    if (APP_SECRET) {
      const assinatura = req.get('X-Hub-Signature-256') || '';
      const esperado = 'sha256=' + crypto.createHmac('sha256', APP_SECRET).update(req.rawBody || '').digest('hex');
      if (assinatura !== esperado) {
        console.error('[webhook] Assinatura inválida — mensagem ignorada.');
        return;
      }
    }

    const valor = req.body?.entry?.[0]?.changes?.[0]?.value;
    const mensagem = valor?.messages?.[0];
    if (!mensagem) return; // é só status de entrega/leitura, ignora

    const de = mensagem.from; // telefone do cliente, ex: 5511999999999
    let textoDigitado = '';
    let idInterativo = '';

    if (mensagem.type === 'text') {
      textoDigitado = mensagem.text?.body || '';
    } else if (mensagem.type === 'interactive') {
      const inter = mensagem.interactive;
      if (inter.type === 'list_reply') {
        idInterativo = inter.list_reply?.id || '';
        textoDigitado = inter.list_reply?.title || '';
      } else if (inter.type === 'button_reply') {
        idInterativo = inter.button_reply?.id || '';
        textoDigitado = inter.button_reply?.title || '';
      }
    } else {
      // áudio, imagem etc: devolve a lista mesmo assim
      contagem.listas_enviadas += 1;
      salvarContagem();
      await enviarListaSetores(de);
      return;
    }

    const setor = acharSetor(textoDigitado, idInterativo);
    if (setor) {
      // Cliente escolheu o setor (por lista, botão, número 1-6 ou nome digitado)
      registrarEscolhaSetor(setor);
      await enviarBotaoSetor(de, setor);
      return;
    }

    const textoNormalizado = normalizar(textoDigitado);
    if (textoNormalizado.includes('localiza') || textoNormalizado.includes('onde fica') || textoNormalizado.includes('onde voces ficam') || textoNormalizado.includes('endereco') || textoNormalizado.includes('mapa') || textoNormalizado.includes('rota') || textoNormalizado.includes('como chegar') || textoNormalizado.includes('como chego')) {
      await enviarBotaoLocalizacao(de);
      return;
    }
    if (SAUDACOES.some(s => textoNormalizado.includes(s)) || textoNormalizado === '') {
      contagem.listas_enviadas += 1;
      salvarContagem();
      await enviarListaSetores(de);
      return;
    }

    // Não entendeu: mostra a lista de novo
    contagem.nao_entendeu += 1;
    contagem.listas_enviadas += 1;
    salvarContagem();
    await enviarTexto(de, 'Não entendi. Escolha um setor na lista abaixo para eu te direcionar:');
    await enviarListaSetores(de);
  } catch (e) {
    console.error('[webhook] Erro ao processar:', e);
  }
});

app.listen(PORT, () => {
  console.log(`Bot Mineradora DoValle rodando na porta ${PORT}`);
  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
    console.log('AVISO: configure WHATSAPP_TOKEN e PHONE_NUMBER_ID (veja .env.example).');
  }
});

// Monta os voos do painel a partir de quatro fontes:
//   AMS          → malha (chegadas e saídas programadas) — base obrigatória
//   FlightRadar  → ETA das chegadas
//   SIGA         → ETD das saídas e cancelamento por perna
//   Loader API   → escalação, operador e andon
//   Limpeza API  → escalação da líder
//   QTU-QTA API  → caminhões de QTU e QTA
const { isHorarioValido, minutosAteHorario } = require('../utils/parseHorario');
const { hojeBR } = require('../utils/tempo');
const { chaveVoo, chaveCanonica } = require('../utils/voo');
const ams = require('./amsService');
const siga = require('./sigaService');
const flightradar = require('./flightradarService');
const loader = require('./loaderService');
const limpeza = require('./limpezaService');
const qtuqta = require('./qtuqtaService');

// ─── CACHE EM MEMÓRIA ─────────────────────────────────────────────────────────
// TTL de 25 s: evita chamadas repetidas em burst (várias abas, reloads).
let _voosCache = null;
let _voosCacheExpiry = 0;
const CACHE_TTL_MS = 25_000;

const TRANSITO_MAX_MIN = 180;      // até 3 h entre STA e STD = TRÂNSITO
const PAREAMENTO_MAX_MIN = 720;    // par chegada/saída só se for até 12 h depois

// ─── ANDON DO LOADER ──────────────────────────────────────────────────────────
function calcLoaderAndon(loader) {
  const escalado = (loader.loader1 || loader.loader2) && (loader.operador1 || loader.operador2);
  const posicionado = escalado && (loader.chegadaOp1 || loader.chegadaOp2);

  if (posicionado) return 'VERDE';

  const minSLA = loader.sla ? (minutosAteHorario(loader.sla) ?? null) : null;

  if (minSLA !== null && minSLA <= 5)  return 'VERMELHO';
  if (minSLA !== null && minSLA <= 10) return 'AMARELO_PISCANDO';
  if (minSLA !== null && minSLA <= 15) return 'AMARELO';
  if (escalado) return 'AZUL';
  return 'CINZA';
}

// ─── STATUS DA LIMPEZA ─────────────────────────────────────────────
// Líder aceitou o voo no app (escalado da API da LIMPEZA: aceito, despachado, encerrado…) → VERDE.
// Sem aceite: cinza até 10 min antes do horário, amarelo de 10 a 5 min antes e vermelho
// nos últimos 5 min (e depois do horário).
function statusServico(horario, { escalado } = {}) {
  if (escalado) return 'VERDE';
  const mins = minutosAteHorario(horario);
  if (mins === null) return 'CINZA';
  if (mins <= 5) return 'VERMELHO';
  if (mins <= 10) return 'AMARELO';
  return 'CINZA';
}

// ─── STATUS DO QTU / QTA ──────────────────────────────────────────
// Concluído → VERDE. Escalado ou em andamento → AZUL. O caminhão atende entre o calço e a
// saída, então a CHEGADA sem escala fica cinza. Na SAÍDA sem escala: amarelo a 30 min do
// horário e vermelho a 15 min (SLA do QTU-QTA: iniciar até 15 min antes do STD).
function statusQtuQta(horario, tipoOperacao, s) {
  if (!s) return 'CINZA';
  if (s.concluido) return 'VERDE';
  if (s.escalado) return 'AZUL';
  if (tipoOperacao !== 'SAIDA') return 'CINZA';
  const mins = minutosAteHorario(horario);
  if (mins === null) return 'CINZA';
  if (mins <= 15) return 'VERMELHO';
  if (mins <= 30) return 'AMARELO';
  return 'CINZA';
}

// ─── TIPO DE SOLO ─────────────────────────────────────────────────────────────
// A malha do AMS traz chegada e saída em registros separados. O par é a saída
// da mesma aeronave (mesmo prefixo) com a menor diferença positiva, até 12 h.
// Diferença de até 3 h = TRÂNSITO, senão NORMAL. Os dois lados recebem o mesmo valor.
function calcTipoSolo(pernas) {
  const tipoPorId = new Map();
  const toMin = h => { const [hh, mm] = h.split(':').map(Number); return hh * 60 + mm; };

  const chegadas = pernas.filter(p => p.tipoOperacao === 'CHEGADA' && p.registro);
  const saidas = pernas.filter(p => p.tipoOperacao === 'SAIDA' && p.registro);

  for (const a of chegadas) {
    let melhor = null;
    for (const s of saidas) {
      if (s.registro !== a.registro) continue;
      const diff = (toMin(s.horario) - toMin(a.horario) + 1440) % 1440;
      if (diff <= 0 || diff > PAREAMENTO_MAX_MIN) continue;
      if (!melhor || diff < melhor.diff) melhor = { saida: s, diff };
    }
    if (!melhor) continue;
    const tipo = melhor.diff <= TRANSITO_MAX_MIN ? 'TRÂNSITO' : 'NORMAL';
    tipoPorId.set(a.id, tipo);
    if (!tipoPorId.has(melhor.saida.id)) tipoPorId.set(melhor.saida.id, tipo);
  }
  return tipoPorId;
}

// ─── GETVOOS ─────────────────────────────────────────────────────────────────
async function getVoos() {
  const now = Date.now();
  if (_voosCache && now < _voosCacheExpiry) {
    return _voosCache;
  }

  const hoje = hojeBR();
  const [malhaR, sigaR, frR, loaderR, limpezaR, qtuqtaR] = await Promise.allSettled([
    ams.pernasDoDia(hoje),
    siga.mapaDoDia(hoje),
    flightradar.mapaDoDia(hoje),
    loader.mapaDoDia(hoje),
    limpeza.mapaDoDia(hoje),
    qtuqta.mapaDoDia(hoje),
  ]);

  // Sem malha não há painel: essa falha sobe como erro
  if (malhaR.status === 'rejected') throw malhaR.reason;

  if (sigaR.status === 'rejected') console.warn('[getVoos] SIGA indisponível:', sigaR.reason?.message);
  if (frR.status === 'rejected') console.warn('[getVoos] FlightRadar indisponível:', frR.reason?.message);
  if (loaderR.status === 'rejected') console.warn('[getVoos] Loader indisponível:', loaderR.reason?.message);
  if (limpezaR.status === 'rejected') console.warn('[getVoos] Limpeza indisponível:', limpezaR.reason?.message);
  if (qtuqtaR.status === 'rejected') console.warn('[getVoos] QTU-QTA indisponível:', qtuqtaR.reason?.message);

  const sigaMap = sigaR.status === 'fulfilled' ? sigaR.value : new Map();
  const frMap = frR.status === 'fulfilled' ? frR.value : new Map();
  const loaderMap = loaderR.status === 'fulfilled' ? loaderR.value : new Map();
  const limpezaMap = limpezaR.status === 'fulfilled' ? limpezaR.value : new Map();
  const qtuqtaMap = qtuqtaR.status === 'fulfilled' ? qtuqtaR.value : new Map();

  const pernas = malhaR.value.map(p => ({
    ...p,
    id: chaveVoo(p.data, p.code, p.numero, p.tipoOperacao),
  }));
  const tipoSoloMap = calcTipoSolo(pernas);

  const voos = pernas
    .map(p => {
      const sg = sigaMap.get(p.id);
      if (sg?.cancelada) return null;

      let horario = p.horario;
      let aeroporto = p.aeroporto;

      if (p.tipoOperacao === 'CHEGADA') {
        const fr = frMap.get(p.id);
        if (fr) {
          horario = fr.horario;
          if (fr.aeroporto) aeroporto = fr.aeroporto;
        }
      } else if (sg) {
        if (sg.horario) horario = sg.horario;
        if (sg.aeroporto) aeroporto = sg.aeroporto;
      }

      const chaveCan = chaveCanonica(p.data, p.code, p.numero, p.tipoOperacao);
      const lo = loaderMap.get(chaveCan);
      const loaderStatus = lo ? calcLoaderAndon(lo) : 'CINZA';
      const limpezaStatus = statusServico(horario, limpeza.buscar(limpezaMap, p));
      const qq = qtuqta.buscar(qtuqtaMap, p);

      return {
        id: p.id,
        tipoOperacao: p.tipoOperacao,
        voo: `${p.code}${p.numero}`,
        code: p.code,
        numeroVoo: p.numero,
        aeroporto,
        horario,
        tempo: minutosAteHorario(horario) ?? 0,
        tipoSolo: tipoSoloMap.get(p.id) || null,
        servicos: {
          loader: { status: loaderStatus },
          limpeza: { status: limpezaStatus },
          qtu: { status: statusQtuQta(horario, p.tipoOperacao, qq?.qtu), operador: qq?.qtu?.operador || null },
          qta: { status: statusQtuQta(horario, p.tipoOperacao, qq?.qta), operador: qq?.qta?.operador || null },
        },
      };
    })
    .filter(Boolean)
    .filter(v => isHorarioValido(v.horario))
    .filter(v => {
      const mins = minutosAteHorario(v.horario);
      return mins !== null && mins <= 90; // entrada: até 1h30 de antecedência
    })
    .filter(v => {
      const mins = minutosAteHorario(v.horario);
      if (mins > 0) return true;                              // futuro: sempre mantém
      if (v.servicos.loader.status === 'VERDE') return false; // VERDE: sai ao virar passado
      return mins > -60;                                      // demais: 60 min após o horário
    })
    .sort((a, b) =>
      (minutosAteHorario(a.horario) ?? 9999) - (minutosAteHorario(b.horario) ?? 9999)
    )
    .slice(0, 12);

  const nCheg = voos.filter(v => v.tipoOperacao === 'CHEGADA').length;
  const nSaid = voos.filter(v => v.tipoOperacao === 'SAIDA').length;
  console.log(`[getVoos] ${voos.length} voos (${nCheg} chegadas, ${nSaid} saídas)`);

  _voosCache = voos;
  _voosCacheExpiry = Date.now() + CACHE_TTL_MS;

  return voos;
}

module.exports = { getVoos, statusQtuQta, statusServico };

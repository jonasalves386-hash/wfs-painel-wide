// SIGA: horário real de saída (ETD) e cancelamento por perna.
// Snapshot: GET {MALHA_BASE_URL}/siga-flights/public com x-api-key.
// Cancelamento: status_flight_arrival / status_flight_departure === 'C' (por perna).
const { normalizarVoo, chaveVoo } = require('../utils/voo');
const { dataDMYparaISO, horaValida } = require('../utils/tempo');

async function buscarSnapshot() {
  const base = process.env.MALHA_BASE_URL;
  if (!base) throw new Error('SIGA_SEM_MALHA_BASE_URL');
  const res = await fetch(`${base.replace(/\/$/, '')}/siga-flights/public`, {
    headers: { 'x-api-key': process.env.SIGA_STREAM_API_KEY || '' },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`SIGA_HTTP_${res.status}`);
  const dados = await res.json();
  if (!Array.isArray(dados)) throw new Error('SIGA_FORMATO_INVALIDO');
  return dados;
}

// Mapa chaveVoo → { cancelada, horario (ETD, só saída), aeroporto (destino, só saída) }
async function mapaDoDia(dia) {
  const linhas = await buscarSnapshot();
  const mapa = new Map();

  for (const r of linhas) {
    if (r.number_arrival) {
      const { code, numero } = normalizarVoo(r.number_arrival);
      const data = dataDMYparaISO(r.sta_date);
      if (code && data === dia) {
        mapa.set(chaveVoo(data, code, numero, 'CHEGADA'), {
          cancelada: String(r.status_flight_arrival).trim() === 'C',
        });
      }
    }
    if (r.number_departure) {
      const { code, numero } = normalizarVoo(r.number_departure);
      const data = dataDMYparaISO(r.std_date);
      if (code && data === dia) {
        mapa.set(chaveVoo(data, code, numero, 'SAIDA'), {
          cancelada: String(r.status_flight_departure).trim() === 'C',
          horario: horaValida(r.etd_time),
          aeroporto: String(r.des || '').trim().toUpperCase(),
        });
      }
    }
  }
  return mapa;
}

module.exports = { mapaDoDia };

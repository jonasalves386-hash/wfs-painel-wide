// FlightRadar/Winglet: ETA das chegadas ao vivo.
// GET {FLIGHTRADAR_API_URL} com x-api-token = timestamp em ms (obrigatório).
// Horários vêm no horário local de Brasília, sem offset: "YYYY-MM-DD HH:MM:SS".
const { normalizarVoo, chaveVoo } = require('../utils/voo');
const { horaValida } = require('../utils/tempo');

async function buscarSnapshot() {
  const url = process.env.FLIGHTRADAR_API_URL;
  if (!url) throw new Error('FLIGHTRADAR_SEM_URL');
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'x-api-token': String(Date.now()) },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`FLIGHTRADAR_HTTP_${res.status}`);
  const json = await res.json();
  const linhas = Array.isArray(json) ? json : json?.data;
  if (!Array.isArray(linhas)) throw new Error('FLIGHTRADAR_FORMATO_INVALIDO');
  return linhas;
}

// Mapa chaveVoo(CHEGADA) → { horario (ETA), aeroporto (origem) }
// A junção usa a data do STA (horário programado). Se o mesmo voo aparecer
// mais de uma vez no mesmo dia, o registro é descartado: não se chuta qual é.
async function mapaDoDia(dia) {
  const linhas = await buscarSnapshot();
  const mapa = new Map();
  const contagem = new Map();

  for (const r of linhas) {
    if (!r || typeof r !== 'object') continue;
    const { code, numero } = normalizarVoo(r.flight_number);
    if (!code) continue;

    const data = String(r.STA || '').slice(0, 10);
    if (data !== dia) continue;

    const horario = horaValida(String(r.ETA || '').slice(11, 16));
    if (!horario) continue;

    const id = chaveVoo(data, code, numero, 'CHEGADA');
    contagem.set(id, (contagem.get(id) || 0) + 1);
    mapa.set(id, {
      horario,
      aeroporto: String(r.from_airport || '').trim().toUpperCase(),
    });
  }

  for (const [id, n] of contagem) {
    if (n > 1) mapa.delete(id);
  }
  return mapa;
}

module.exports = { mapaDoDia };

// Pushback: operador escalado por voo de saída, da ferramenta WFS-PUSHBACK.
// GET {PUSHBACK_API_URL}/escalados?data=YYYY-MM-DD com x-api-key (somente servidor).
// A API só lista voos escalados: voo ausente = não escalado. Pushback só existe na saída.
const { normalizarVoo, chaveCanonica } = require('../utils/voo');

async function buscarEscalados(dia) {
  const base = process.env.PUSHBACK_API_URL;
  const chave = process.env.PUSHBACK_API_KEY;
  if (!base) throw new Error('PUSHBACK_SEM_URL');
  if (!chave) throw new Error('PUSHBACK_SEM_API_KEY');
  const res = await fetch(`${base.replace(/\/$/, '')}/escalados?data=${encodeURIComponent(dia)}`, {
    headers: { 'x-api-key': chave },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`PUSHBACK_HTTP_${res.status}`);
  const json = await res.json();
  if (!Array.isArray(json)) throw new Error('PUSHBACK_FORMATO_INVALIDO');
  return json;
}

// Mapa chaveCanonica (SAIDA) → { escalado, concluido }
// concluido: pushback finalizado ou operador já na posição (equivale ao "posicionado" do loader)
async function mapaDoDia(dia) {
  const lista = await buscarEscalados(dia);
  const mapa = new Map();

  for (const r of lista) {
    if (!r.escalado || !r.saida?.voo || !r.saida?.data) continue;
    const { code, numero } = normalizarVoo(r.saida.voo);
    if (!numero) continue;
    mapa.set(chaveCanonica(r.saida.data, code, numero, 'SAIDA'), {
      escalado: true,
      concluido: r.finalizado === true || Boolean(r.na_posicao),
    });
  }
  return mapa;
}

module.exports = { mapaDoDia };

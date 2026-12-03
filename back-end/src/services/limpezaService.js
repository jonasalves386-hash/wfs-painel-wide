// Limpeza: escalação da líder por perna (chegada e saída), da ferramenta WFS-LIMPEZA.
// GET {LIMPEZA_API_URL}/escalacoes?data=YYYY-MM-DD com x-api-key (somente servidor).
// Documentação: WFS-LIMPEZA/docs/API-INTEGRACAO.md
const { normalizarVoo, chaveCanonica } = require('../utils/voo');

const ESTADOS_ENCERRADOS = ['encerrado', 'finalizado'];

async function buscarEscalacoes(dia) {
  const base = process.env.LIMPEZA_API_URL;
  const chave = process.env.LIMPEZA_API_KEY;
  if (!base) throw new Error('LIMPEZA_SEM_URL');
  if (!chave) throw new Error('LIMPEZA_SEM_API_KEY');
  const res = await fetch(`${base.replace(/\/$/, '')}/escalacoes?data=${encodeURIComponent(dia)}`, {
    headers: { 'x-api-key': chave },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`LIMPEZA_HTTP_${res.status}`);
  const json = await res.json();
  if (!Array.isArray(json?.voos)) throw new Error('LIMPEZA_FORMATO_INVALIDO');
  return json.voos;
}

// Mapa chaveCanonica → { escalado, encerrado }
async function mapaDoDia(dia) {
  const voos = await buscarEscalacoes(dia);
  const mapa = new Map();

  for (const v of voos) {
    const tipo = v.sentido === 'saida' ? 'SAIDA' : v.sentido === 'chegada' ? 'CHEGADA' : null;
    if (!tipo || v.cancelado) continue;

    const { code, numero } = normalizarVoo(v.voo);
    const data = String(v.data || '').trim();
    if (!numero || !data) continue;

    mapa.set(chaveCanonica(data, code, numero, tipo), {
      escalado: v.escalado === true,
      encerrado: ESTADOS_ENCERRADOS.includes(String(v.estado || '').toLowerCase()),
    });
  }
  return mapa;
}

module.exports = { mapaDoDia };

// Loader: escalações (loader, operador e horários) da ferramenta de loader.
// GET {LOADER_API_URL}/escalacoes?data=YYYY-MM-DD com x-api-key (somente servidor).
// Documentação: api-integracao.md
const { normalizarVoo, chaveCanonica } = require('../utils/voo');
const { horaValida } = require('../utils/tempo');

// "**" na API significa "não se aplica" na tela: trata como vazio
const limpo = valor => (valor && valor !== '**' ? String(valor).trim() : '');

async function buscarEscalacoes(dia) {
  const base = process.env.LOADER_API_URL;
  const chave = process.env.LOADER_API_KEY;
  if (!base) throw new Error('LOADER_SEM_URL');
  if (!chave) throw new Error('LOADER_SEM_API_KEY');
  const res = await fetch(`${base.replace(/\/$/, '')}/escalacoes?data=${encodeURIComponent(dia)}`, {
    headers: { 'x-api-key': chave },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`LOADER_HTTP_${res.status}`);
  const json = await res.json();
  if (!Array.isArray(json?.voos)) throw new Error('LOADER_FORMATO_INVALIDO');
  return json.voos;
}

// Mapa chaveCanonica (LATAM sempre como LA) → { sla, loader1, operador1, chegadaOp1, loader2, operador2, chegadaOp2 }
// escalacoes[0] é o porão 1 (traseiro) e escalacoes[1] é o porão 2 (dianteiro).
async function mapaDoDia(dia) {
  const voos = await buscarEscalacoes(dia);
  const mapa = new Map();

  for (const v of voos) {
    const tipo = v.sentido === 'saida' ? 'SAIDA' : v.sentido === 'chegada' ? 'CHEGADA' : null;
    if (!tipo) continue;

    const { code: codeVoo, numero } = normalizarVoo(v.voo);
    const code = String(v.companhia || codeVoo || '').trim().toUpperCase();
    const data = String(v.data || '').trim();
    if (!code || !numero || !data) continue;

    const escalacoes = Array.isArray(v.escalacoes) ? v.escalacoes : [];
    const p1 = escalacoes[0] || {};
    const p2 = escalacoes[1] || {};

    mapa.set(chaveCanonica(data, code, numero, tipo), {
      sla: horaValida(v.sla),
      loader1: limpo(p1.loader),
      operador1: limpo(p1.operador),
      chegadaOp1: horaValida(p1.chegada),
      loader2: limpo(p2.loader),
      operador2: limpo(p2.operador),
      chegadaOp2: horaValida(p2.chegada),
    });
  }
  return mapa;
}

module.exports = { mapaDoDia };

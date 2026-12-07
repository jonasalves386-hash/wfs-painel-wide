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

// Mapa com duas chaves por voo, para casar com qualquer companhia:
//   1. chaveCanonica (data, companhia, número, tipo);
//   2. chavePrefixo (data, tipo, matrícula da aeronave): usada quando o código da companhia não bate.
// Valor: { escalado, encerrado }
function chavePrefixo(data, tipo, prefixo) {
  return `P|${data}|${tipo}|${String(prefixo || '').trim().toUpperCase()}`;
}

async function mapaDoDia(dia) {
  const voos = await buscarEscalacoes(dia);
  const mapa = new Map();

  for (const v of voos) {
    const tipo = v.sentido === 'saida' ? 'SAIDA' : v.sentido === 'chegada' ? 'CHEGADA' : null;
    if (!tipo || v.cancelado) continue;

    const { code, numero } = normalizarVoo(v.voo);
    const data = String(v.data || '').trim();
    if (!numero || !data) continue;

    const registro = {
      escalado: v.escalado === true,
      encerrado: ESTADOS_ENCERRADOS.includes(String(v.estado || '').toLowerCase()),
    };
    mapa.set(chaveCanonica(data, code, numero, tipo), registro);
    if (v.prefixo) mapa.set(chavePrefixo(data, tipo, v.prefixo), registro);
  }
  return mapa;
}

// Busca um voo da malha no mapa: pela chave canônica e, se não achar, pela matrícula
function buscar(mapa, perna) {
  return mapa.get(chaveCanonica(perna.data, perna.code, perna.numero, perna.tipoOperacao))
    ?? (perna.registro ? mapa.get(chavePrefixo(perna.data, perna.tipoOperacao, perna.registro)) : undefined);
}

module.exports = { mapaDoDia, buscar };

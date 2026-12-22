// QTU e QTA: caminhões de esgotamento (QTU) e de água potável (QTA), da ferramenta WFS-QTUQTA.
// GET {QTUQTA_API_URL}/servicos?data=YYYY-MM-DD com x-api-key (somente servidor).
// A API do QTU-QTA é servidor-a-servidor e NÃO sai pelo domínio (o Nginx devolve 404 em /qtu-qta/api/integracao/):
// no VPS, QTUQTA_API_URL=http://127.0.0.1:3026/api/integracao.
// Documentação: WFS-QTUQTA/docs/API-INTEGRACAO.md
//
// O QTU-QTA devolve uma linha por ROTAÇÃO (chegada + saída do mesmo avião). Cada rotação vira registro
// das duas pernas, então a chegada e a saída do painel mostram o mesmo QTU/QTA.
// O dia do QTU-QTA é o operacional (vira às 02:00): consulta o dia de hoje e o anterior.
const { normalizarVoo, chaveCanonica } = require('../utils/voo');

async function buscarServicos(dia) {
  const base = process.env.QTUQTA_API_URL;
  const chave = process.env.QTUQTA_API_KEY;
  if (!base) throw new Error('QTUQTA_SEM_URL');
  if (!chave) throw new Error('QTUQTA_SEM_API_KEY');
  const res = await fetch(`${base.replace(/\/$/, '')}/servicos?data=${encodeURIComponent(dia)}`, {
    headers: { 'x-api-key': chave },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`QTUQTA_HTTP_${res.status}`);
  const json = await res.json();
  if (!Array.isArray(json?.voos)) throw new Error('QTUQTA_FORMATO_INVALIDO');
  return json.voos;
}

function diaAnterior(dia) {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// "2026-12-15T06:00:00-03:00" → "2026-12-15" (data local que veio da malha); "06:00" → null
function dataDoHorario(valor) {
  const m = String(valor || '').match(/^(\d{4}-\d{2}-\d{2})T/);
  return m ? m[1] : null;
}

function matricula(valor) {
  return String(valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function chavePrefixo(data, tipo, prefixo) {
  return `P|${data}|${tipo}|${matricula(prefixo)}`;
}

// estado do QTU-QTA: SEM_ESCALA, ESCALADO, EM_ANDAMENTO ou CONCLUIDO
function servico(s = {}) {
  const estado = String(s?.estado || 'SEM_ESCALA').toUpperCase();
  return {
    escalado: ['ESCALADO', 'EM_ANDAMENTO', 'CONCLUIDO'].includes(estado),
    emAndamento: estado === 'EM_ANDAMENTO',
    concluido: estado === 'CONCLUIDO',
    operador: s?.operador || null,
  };
}

// Mapa com chaves por perna (canônica e matrícula), como o limpezaService.
// Valor: { qtu: { escalado, emAndamento, concluido, operador }, qta: { ... } }
function montarMapa(rotacoes) {
  const mapa = new Map();
  for (const r of rotacoes) {
    if (!r || r.cancelado) continue;
    const registro = { qtu: servico(r.qtu), qta: servico(r.qta) };
    const pernas = [
      { tipo: 'CHEGADA', voo: r.chegada?.voo, horario: r.chegada?.sta },
      { tipo: 'SAIDA', voo: r.saida?.voo, horario: r.saida?.std },
    ];
    for (const p of pernas) {
      if (!p.voo) continue;
      const { code, numero } = normalizarVoo(p.voo);
      if (!numero) continue;
      const datas = new Set([r.data, dataDoHorario(p.horario)].filter(Boolean));
      for (const data of datas) {
        mapa.set(chaveCanonica(data, code, numero, p.tipo), registro);
        if (matricula(r.prefixo)) mapa.set(chavePrefixo(data, p.tipo, r.prefixo), registro);
      }
    }
  }
  return mapa;
}

async function mapaDoDia(dia) {
  // Antes das 02:00 o voo ainda pertence ao dia operacional anterior no QTU-QTA
  const [hoje, ontem] = await Promise.allSettled([buscarServicos(dia), buscarServicos(diaAnterior(dia))]);
  if (hoje.status === 'rejected') throw hoje.reason;
  const rotacoes = [...(ontem.status === 'fulfilled' ? ontem.value : []), ...hoje.value]; // hoje vence
  return montarMapa(rotacoes);
}

// Busca um voo da malha no mapa: pela chave canônica e, se não achar, pela matrícula
function buscar(mapa, perna) {
  return mapa.get(chaveCanonica(perna.data, perna.code, perna.numero, perna.tipoOperacao))
    ?? (perna.registro ? mapa.get(chavePrefixo(perna.data, perna.tipoOperacao, perna.registro)) : undefined);
}

module.exports = { mapaDoDia, buscar, montarMapa };

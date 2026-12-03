// "LA8084" → { code: "LA", numero: "8084" }
// "TP0089" → { code: "TP", numero: "89" }
// "DT747"  → { code: "DT", numero: "747" }
// "1441M"  → { code: "", numero: "1441M" }
function normalizarVoo(valor) {
  const texto = String(valor || '').trim().toUpperCase().replace(/\s/g, '');
  const m = texto.match(/^([A-Z]{2,3}|[A-Z]\d|\d[A-Z])(\d{1,6}[A-Z]?)$/);
  if (m) return { code: m[1], numero: m[2].replace(/^0+(?=\d)/, '') };
  return { code: '', numero: texto.replace(/^0+(?=\d)/, '') };
}

// Chave de junção entre as fontes: DATA_CODE_NUMERO_TIPO
function chaveVoo(data, code, numero, tipo) {
  return `${data}_${code}_${numero}_${tipo}`;
}

module.exports = { normalizarVoo, chaveVoo };

// Filtro da malha WIDE, espelhado da ferramenta LIMPEZA
// (WFS-LIMPEZA/backend/malha/modelos.json v2026-10-27.1 e companhias-wide.json v2026-11-09.1).
// Um voo entra no painel se o modelo da aeronave for WB (corpo largo) no catálogo da LIMPEZA,
// de QUALQUER companhia (decisão do Jonas, 2026-12-07: todos os voos Wide, não só LATAM).
// Modelos NB e modelos fora do catálogo ficam de fora.
// COMPANHIAS_WIDE (cadastro da LIMPEZA) deixou de filtrar o painel; fica só como referência.

const MODELOS_WIDE = new Set([
  'A332', 'A333', 'A339', 'A359', 'A35K', 'A388',
  'B744', 'B748', 'B763', 'B764', 'B772', 'B77L', 'B77W', 'B788', 'B789', 'B78X',
]);

// Códigos de companhia aceitos (LATAM e cargueiros LATAM incluídos)
const COMPANHIAS_WIDE = new Set([
  'LA', 'LU', '4C', 'LP', 'PZ', 'JJ', 'XL', 'UC', 'M3', 'L7',   // LATAM (inclui LATAM Cargo)
  'OT', 'SID',                                                  // cargueiros autorizados
  'AA', 'TP', '5Y', 'KL', 'AF', 'UX', 'AZ', 'LH', 'LX', 'DL', 'UA',
]);

function ehVooWide({ modelo }) {
  return MODELOS_WIDE.has(String(modelo || '').trim().toUpperCase());
}

module.exports = { MODELOS_WIDE, COMPANHIAS_WIDE, ehVooWide };

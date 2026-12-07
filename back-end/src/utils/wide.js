// Filtro da malha WIDE, espelhado da ferramenta LIMPEZA
// (WFS-LIMPEZA/backend/malha/modelos.json v2026-10-27.1 e companhias-wide.json v2026-11-09.1).
// Um voo entra no painel só se:
//   1. o modelo da aeronave for WB (corpo largo) no catálogo da LIMPEZA;
//   2. o código da companhia (AMS) estiver no cadastro WIDE, cargueiros autorizados incluídos.
// Modelos NB e modelos fora do catálogo ficam de fora. Mantenha em sincronia com a LIMPEZA.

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

function ehVooWide({ modelo, companhia }) {
  return MODELOS_WIDE.has(String(modelo || '').trim().toUpperCase())
    && COMPANHIAS_WIDE.has(String(companhia || '').trim().toUpperCase());
}

module.exports = { MODELOS_WIDE, COMPANHIAS_WIDE, ehVooWide };

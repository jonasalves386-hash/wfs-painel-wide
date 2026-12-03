// Datas e horas de Brasília. Usa o fuso IANA, então não assume UTC-3 fixo.
const FUSO = 'America/Sao_Paulo';

const formatoDia = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit',
});
const formatoHora = new Intl.DateTimeFormat('en-GB', {
  timeZone: FUSO, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function partes(formato, instante) {
  return Object.fromEntries(formato.formatToParts(instante).map(p => [p.type, p.value]));
}

// Instante (Date ou string com offset) → "YYYY-MM-DD" no dia de Brasília
function diaBR(instante) {
  const d = new Date(instante);
  if (Number.isNaN(d.getTime())) return '';
  const p = partes(formatoDia, d);
  return `${p.year}-${p.month}-${p.day}`;
}

// Instante (Date ou string com offset) → "HH:MM" no horário de Brasília
function horarioBR(instante) {
  const d = new Date(instante);
  if (Number.isNaN(d.getTime())) return '';
  const p = partes(formatoHora, d);
  return `${p.hour}:${p.minute}`;
}

function hojeBR() {
  return diaBR(new Date());
}

// "DD/MM/YYYY" → "YYYY-MM-DD" (formato de data do SIGA)
function dataDMYparaISO(valor) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(valor || '').trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}

// Aceita só HH:MM válido; qualquer outra coisa vira ''
function horaValida(valor) {
  const t = String(valor || '').trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : '';
}

module.exports = { FUSO, diaBR, horarioBR, hojeBR, dataDMYparaISO, horaValida };

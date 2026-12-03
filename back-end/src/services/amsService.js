// Malha (chegadas e saídas) vinda do AMS.
// Login: POST {MALHA_BASE_URL}/login {nome, matricula} → token Bearer.
// Dados: GET {MALHA_BASE_URL}/flights (lista completa, bem grande: ~57 MB).
const { diaBR, horarioBR } = require('../utils/tempo');
const { ehVooWide } = require('../utils/wide');

const TOKEN_VALIDADE_MS = 30 * 60 * 1000;
let token = null;
let tokenExpira = 0;

function baseUrl() {
  const base = process.env.MALHA_BASE_URL;
  if (!base) throw new Error('AMS_SEM_MALHA_BASE_URL');
  return base.replace(/\/$/, '');
}

async function login() {
  const res = await fetch(`${baseUrl()}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nome: process.env.MALHA_LOGIN_NOME,
      matricula: process.env.MALHA_LOGIN_MATRICULA,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`AMS_LOGIN_HTTP_${res.status}`);
  const json = await res.json();
  if (!json?.token) throw new Error('AMS_TOKEN_AUSENTE');
  token = json.token;
  tokenExpira = Date.now() + TOKEN_VALIDADE_MS;
}

async function buscarFlights() {
  return fetch(`${baseUrl()}/flights`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(60000),
  });
}

async function obterFlightsBrutos() {
  if (!token || Date.now() >= tokenExpira) await login();
  let res = await buscarFlights();
  if (res.status === 401) { // token expirou antes do prazo: loga de novo uma vez
    await login();
    res = await buscarFlights();
  }
  if (!res.ok) throw new Error(`AMS_FLIGHTS_HTTP_${res.status}`);
  const dados = await res.json();
  if (!Array.isArray(dados)) throw new Error('AMS_FORMATO_INVALIDO');
  return dados;
}

// "YYYY-MM-DD" → dia anterior / seguinte, para pré-filtrar pela data UTC antes do fuso
function diaVizinho(dia, delta) {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

// Pernas do dia (Brasília). Devolve o formato interno:
// { tipoOperacao, data, code, numero, aeroporto, horario, registro }
async function pernasDoDia(dia) {
  const brutos = await obterFlightsBrutos();
  const minimo = diaVizinho(dia, -1);
  const maximo = diaVizinho(dia, 1);

  const pernas = [];
  for (const r of brutos) {
    const agendado = r.scheduled_datetime;
    if (!agendado) continue;
    const dataUTC = String(agendado).slice(0, 10);
    if (dataUTC < minimo || dataUTC > maximo) continue;

    const tipoOperacao = r.nature === 'arrival' ? 'CHEGADA'
      : r.nature === 'departure' ? 'SAIDA' : null;
    if (!tipoOperacao) continue;

    const data = diaBR(agendado);
    if (data !== dia) continue;

    const code = String(r.code || '').trim().toUpperCase();
    if (!ehVooWide({ modelo: r.aircraft_model, companhia: code })) continue;

    const numero = String(r.flight_number || '').trim().toUpperCase().replace(/^0+(?=\d)/, '');
    if (!numero) continue;

    pernas.push({
      tipoOperacao,
      data,
      code,
      numero,
      aeroporto: String((tipoOperacao === 'CHEGADA' ? r.origin : r.destination) || '').trim().toUpperCase(),
      horario: horarioBR(agendado),
      registro: String(r.aircraft_registration || '').trim().toUpperCase() || null,
    });
  }
  return pernas;
}

module.exports = { pernasDoDia };

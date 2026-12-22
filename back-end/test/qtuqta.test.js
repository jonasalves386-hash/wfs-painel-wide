'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const qtuqta = require('../src/services/qtuqtaService');
const { statusQtuQta } = require('../src/services/malhaService');

function rotacao(overrides = {}) {
  return {
    id: 'm-abc1',
    data: '2026-12-15',
    prefixo: 'PRXTA',
    cancelado: false,
    chegada: { voo: 'LA8084', sta: '2026-12-15T06:00:00-03:00' },
    saida: { voo: 'LA8085', std: '2026-12-15T09:00:00-03:00' },
    qta: { estado: 'CONCLUIDO', operador: 'Maria Souza' },
    qtu: { estado: 'ESCALADO', operador: 'Bruno Dias' },
    ...overrides,
  };
}

const perna = (tipoOperacao, code, numero, registro = null, data = '2026-12-15') => ({ data, code, numero, tipoOperacao, registro });

test('casa chegada e saída da rotação pela chave canônica (LATAM LP/JJ/4C = LA)', () => {
  const mapa = qtuqta.montarMapa([rotacao()]);
  const chegada = qtuqta.buscar(mapa, perna('CHEGADA', 'JJ', '8084'));
  const saida = qtuqta.buscar(mapa, perna('SAIDA', 'LA', '8085'));
  assert.equal(chegada.qta.concluido, true);
  assert.equal(saida.qtu.escalado, true);
  assert.equal(saida.qtu.concluido, false);
  assert.equal(saida.qtu.operador, 'Bruno Dias');
  assert.equal(qtuqta.buscar(mapa, perna('SAIDA', 'LA', '8084')), undefined);
});

test('casa pela matrícula (com ou sem hífen) quando o voo não bate', () => {
  const mapa = qtuqta.montarMapa([rotacao({ saida: { voo: 'TP0089', std: '2026-12-15T09:00:00-03:00' } })]);
  assert.ok(qtuqta.buscar(mapa, perna('SAIDA', 'XX', '1', 'PR-XTA')));
  assert.equal(qtuqta.buscar(mapa, perna('SAIDA', 'XX', '1', 'PR-ZZZ')), undefined);
});

test('ignora cancelada e grava também a data do horário (virada do dia)', () => {
  assert.equal(qtuqta.montarMapa([rotacao({ cancelado: true })]).size, 0);
  const mapa = qtuqta.montarMapa([rotacao({ saida: { voo: 'LA8085', std: '2026-12-16T01:00:00-03:00' } })]);
  assert.ok(qtuqta.buscar(mapa, perna('SAIDA', 'LA', '8085', null, '2026-12-16')));
});

test('status: concluído verde, escalado azul, chegada sem escala cinza, saída sem escala por horário', () => {
  const agora = new Date();
  const hhmm = (min) => {
    const d = new Date(agora.getTime() + min * 60000);
    return d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
  };
  const sem = { escalado: false, concluido: false };
  assert.equal(statusQtuQta(hhmm(60), 'SAIDA', { escalado: true, concluido: true }), 'VERDE');
  assert.equal(statusQtuQta(hhmm(5), 'SAIDA', { escalado: true, concluido: false }), 'AZUL');
  assert.equal(statusQtuQta(hhmm(5), 'CHEGADA', sem), 'CINZA');
  assert.equal(statusQtuQta(hhmm(60), 'SAIDA', sem), 'CINZA');
  assert.equal(statusQtuQta(hhmm(25), 'SAIDA', sem), 'AMARELO');
  assert.equal(statusQtuQta(hhmm(10), 'SAIDA', sem), 'VERMELHO');
  assert.equal(statusQtuQta(hhmm(10), 'SAIDA', undefined), 'CINZA');
});

test('mapaDoDia lê hoje e ontem com x-api-key; sem variáveis falha (painel segue cinza)', async () => {
  const original = global.fetch;
  const env = { ...process.env };
  const urls = [];
  try {
    process.env.QTUQTA_API_URL = 'http://127.0.0.1:3026/api/integracao/';
    process.env.QTUQTA_API_KEY = 'segredo';
    global.fetch = async (url, opts) => {
      urls.push(url);
      assert.equal(opts.headers['x-api-key'], 'segredo');
      const data = new URL(url).searchParams.get('data');
      return { ok: true, json: async () => ({ voos: data === '2026-12-15' ? [rotacao()] : [] }) };
    };
    const mapa = await qtuqta.mapaDoDia('2026-12-15');
    assert.deepEqual(urls.sort(), [
      'http://127.0.0.1:3026/api/integracao/servicos?data=2026-12-14',
      'http://127.0.0.1:3026/api/integracao/servicos?data=2026-12-15',
    ]);
    assert.ok(qtuqta.buscar(mapa, perna('SAIDA', 'LA', '8085')));
    delete process.env.QTUQTA_API_URL;
    await assert.rejects(() => qtuqta.mapaDoDia('2026-12-15'), /QTUQTA_SEM_URL/);
  } finally {
    global.fetch = original;
    process.env = env;
  }
});

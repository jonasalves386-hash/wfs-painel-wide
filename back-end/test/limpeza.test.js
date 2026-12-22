'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { statusServico } = require('../src/services/malhaService');

test('limpeza: líder aceitou o voo (escalado) fica VERDE, em qualquer estado depois do aceite', () => {
  assert.equal(statusServico('23:59', { escalado: true, encerrado: false }), 'VERDE');
  assert.equal(statusServico('23:59', { escalado: true, encerrado: true }), 'VERDE');
  assert.equal(statusServico('00:00', { escalado: true }), 'VERDE');
});

test('limpeza: sem aceite segue a regra de horário; sem horário ou sem dado = CINZA', () => {
  assert.equal(statusServico(null, { escalado: false }), 'CINZA');
  assert.equal(statusServico('xx', undefined), 'CINZA');
});

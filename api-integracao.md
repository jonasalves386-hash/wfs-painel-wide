  # LOADER — API de integração (escalações em tempo real)

Somente leitura. Entrega os mesmos voos da tela de Operação, com a escalação de loader, operador e horários.

## Acesso

- Base em produção: `https://coidatacenter.com/api-wfs-loader/integracao`
- Cabeçalho obrigatório em toda chamada: `x-api-key: <chave>`. A chave não é aceita na URL.
- Uso de servidor para servidor. Não coloque a chave em código de navegador ou aplicativo distribuído.

| Resposta | Significado |
|---|---|
| 400 | `data` inválida |
| 401 | chave ausente ou errada |
| 429 | requisições ou conexões demais; respeite o cabeçalho `Retry-After` |
| 503 | API sem chave configurada no servidor, ou banco indisponível |

## 1. Foto do dia

`GET /escalacoes` (hoje) ou `GET /escalacoes?data=2026-11-25`

```bash
curl -H "x-api-key: $LOADER_API_KEY" https://coidatacenter.com/api-wfs-loader/integracao/escalacoes
```

```json
{
  "data": "2026-11-25",
  "atualizado_em": "2026-11-25T13:08:00.000Z",
  "total": 1,
  "voos": [
    {
      "id": "ARR_123",
      "voo": "LA8084",
      "companhia": "LA",
      "sentido": "chegada",
      "data": "2026-11-25",
      "prefixo": "PT-MUD",
      "modelo": "B77W",
      "origem_destino": "MIA",
      "box": "509",
      "sta_std": "10:00",
      "eta_etd": "10:12",
      "calco_push": null,
      "sla": "09:57",
      "cancelado": false,
      "finalizado": false,
      "transito": { "id": "DEP_456", "voo": "LA8085", "sentido": "saida" },
      "escalacoes": [
        { "porao": 1, "posicao": "traseiro", "loader": "LM30530", "loader_apelido": "ORB9218", "operador": "NOME DO OPERADOR",
          "chegada": "09:40", "inicio": "10:05", "termino": "10:50", "observacao": null },
        { "porao": 2, "posicao": "dianteiro", "loader": null, "loader_apelido": null, "operador": null,
          "chegada": null, "inicio": null, "termino": null, "observacao": null }
      ]
    }
  ]
}
```

### Campos

- `id`: identificador do voo. Use como chave.
- `sentido`: `chegada` ou `saida`.
- `data` e horários (`sta_std`, `eta_etd`, `calco_push`, `sla`, `chegada`, `inicio`, `termino`): horário de Brasília, `HH:MM`. Os horários não trazem a data.
- `calco_push`: calço na chegada, push na saída.
- Nos campos de escalação, `**` significa marcado como "não se aplica" na tela. `null` significa vazio.
- `escalacoes` tem sempre 2 itens: porão 1 (traseiro) e porão 2 (dianteiro).
- `loader` com `operador` e sem `chegada` é reserva: o operador ainda não tem hora de chegada.
- `loader_apelido`: código ORB, quando o equipamento tem um.
- `transito`: o outro voo da mesma aeronave quando ela fica até 2h30 em solo. Quando o par cruza a meia-noite, a lista do dia inclui os dois voos, e um deles tem `data` diferente da data consultada.
- A ordem da lista é a da tela.

## 2. Tempo real (SSE)

`GET /stream` — conexão aberta, sempre da malha de **hoje**.

| Evento | Quando | Conteúdo |
|---|---|---|
| `snapshot` | ao conectar e na virada do dia | `{ data, atualizado_em, voos: [...] }`. Substitua tudo o que você tem. |
| `voo` | voo novo ou com qualquer campo alterado | `{ data, voo }`. Insira ou substitua pelo `voo.id`. |
| `voo_removido` | voo saiu da malha do dia | `{ data, id }` |

- Escalação gravada na tela e atualização de voo chegam em cerca de 1 segundo. Uma releitura a cada 20 segundos cobre o que não gera aviso, inclusive a virada do dia.
- O servidor manda `: ping` a cada 25 segundos. Se a conexão cair, reconecte com espera crescente (1 s, 2 s, 4 s, até 60 s). O `snapshot` da reconexão recupera o que passou.
- Depois de um `voo` ou `voo_removido`, reordene por conta própria se a ordem importar.
- O `EventSource` do navegador não envia cabeçalhos. No servidor, use `fetch` com leitura em fluxo ou um cliente SSE que aceite cabeçalhos.

Exemplo em Node 20+:

```js
const res = await fetch('https://coidatacenter.com/api-wfs-loader/integracao/stream', {
  headers: { 'x-api-key': process.env.LOADER_API_KEY },
});
if (!res.ok) throw new Error(`HTTP ${res.status}`);

const voos = new Map();
const texto = new TextDecoder();
let buffer = '';
for await (const pedaco of res.body) {
  buffer += texto.decode(pedaco, { stream: true });
  const blocos = buffer.split('\n\n');
  buffer = blocos.pop();
  for (const bloco of blocos) {
    const evento = bloco.match(/^event: (.*)$/m)?.[1];
    const json = bloco.match(/^data: (.*)$/m)?.[1];
    if (!evento || !json) continue;
    const dados = JSON.parse(json);
    if (evento === 'snapshot') { voos.clear(); for (const v of dados.voos) voos.set(v.id, v); }
    if (evento === 'voo') voos.set(dados.voo.id, dados.voo);
    if (evento === 'voo_removido') voos.delete(dados.id);
  }
}
// Chegou aqui: a conexão caiu. Reconecte.
```

## Ativar no servidor

1. Gerar a chave: `openssl rand -hex 32`.
2. Gravar em `backend/.env`: `LOADER_API_KEY=<chave>` (mínimo de 32 caracteres).
3. Reiniciar: `pm2 restart wfs-loader --update-env`.

Para trocar a chave, repita os passos. Conexões já abertas continuam até o reinício.

# F04: contrato

**Pré-requisitos:** produto no ar com a seed; `$API` = `$WEB`; `$KEY` do README; evento publicado `$E` e um rascunho.

| Item | Verificação | Esperado |
|---|---|---|
| C-F04-1 | as três rotas sem chave e com chave errada, inclusive com corpo inválido e id inexistente | 401 `{"error":"unauthorized"}` |
| C-F04-2 | `GET /api/partner/events` | 200; itens só com `id`, `name`, `startsAt`, `priceCents`, `availableSeats` nos tipos do contrato |
| C-F04-3 | criar rascunho pela gestão, listar, publicar, listar | ausente; depois presente com nome, preço e horário iguais aos digitados |
| C-F04-4 | compra válida | 202 só com `ticketId`, `code`, `status: "pending"`; `availableSeats` cai 1 |
| C-F04-5 | sem `buyerEmail`; e-mail `x`; cartão `123`; cartão número; JSON quebrado; corpo vazio | 422 `invalid_request` |
| C-F04-6 | corpo inválido em evento inexistente; corpo válido em inexistente e em rascunho | 422; 404 `event_not_available`; 404 |
| C-F04-7 | compra em evento lotado | 409 `sold_out` |
| C-F04-8 | consultar o ingresso até o gateway responder | 200 com os cinco campos; `pending` vira `confirmed` |
| C-F04-9 | consultar id inexistente | 404 `ticket_not_found` |
| C-F04-10 | consultar ingresso comprado na vitrine | 200 com o mesmo código de "Meus ingressos" |
| C-F04-11 | rajada de 30 `POST` em lotação 5, em dois eventos novos | 5 × 202 e 25 × 409 em cada |
| C-F04-12 | lotação 2: uma compra na vitrine, uma na API, terceira em cada canal | terceira recusada nos dois |

## Mapeamento

| Critério do PRD | Itens |
|---|---|
| AC-F04-1 | C-F04-1 |
| AC-F04-2 | C-F04-2, C-F04-3, C-F04-4 |
| AC-F04-3 | C-F04-4 |
| AC-F04-4 | C-F04-5, C-F04-6, C-F04-7 |
| AC-F04-5 | C-F04-8, C-F04-9, C-F04-10 |
| CX-F02-F04 | C-F04-3, C-F04-6 |
| CX-F03-F04 | C-F04-10, C-F04-11, C-F04-12 |

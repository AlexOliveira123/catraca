# F04 API de parceiros: spec

## Decisões
- Plugin Fastify encapsulado em `/api/partner`, com hook `onRequest` para a chave: roda antes da leitura do corpo, então 401 vence qualquer outro erro.
- Comparação da chave em tempo constante, sobre o SHA-256 dos dois lados. A chave vem de `config.partnerApiKey`.
- `setErrorHandler` do plugin converte falha de leitura do corpo (JSON quebrado, `Content-Type` errado, corpo vazio ou grande demais) em 422 `invalid_request`.
- A ordem 422, 404, 409 sai do fluxo: valida o corpo, depois chama `purchaseTicket`, que já distingue os outros dois. Nenhuma regra de lotação ou status é repetida aqui (I5).
- `startsAt` em ISO 8601 com `-03:00`.
- A consulta de ingresso não filtra canal.

## Consome
`listEventsOnSale` (F02), `purchaseTicket` e `findTicket` (F03).

## Bordas
Id com caractere inválido é 404. `cardNumber` numérico em vez de string é 422. `Cache-Control: no-store` nas respostas.

# F03 Compra, vagas e gateway: spec

## Lotação sob concorrência (R07)
`purchaseTicket` roda em uma transação:

1. `SELECT ... FROM events WHERE id = $1 FOR UPDATE`. As compras do mesmo evento formam fila; eventos diferentes não se bloqueiam.
2. Se não está publicado: `event_not_available`.
3. Em outro comando, conta pendentes e confirmados. Se `ocupadas >= lotação`: `sold_out`.
4. Insere o ingresso e a cobrança, e confirma.

**Alternativas descartadas.** Contador com `UPDATE ... WHERE sold < capacity` é mais rápido, mas guarda um segundo valor que recusa e cancelamento precisam manter em dia: foi o tipo de divergência da primeira tentativa. `SERIALIZABLE` exige repetir transações, e a rajada do brief vira tempestade de conflitos. Trava em memória não sobrevive a dois processos.

**Custo.** As vendas de um mesmo evento são serializadas, a poucos milissegundos cada. Suficiente para eventos pequenos.

**Prova.** Teste com 30 compras contra lotação 5, repetido em eventos novos e com dois pools (dois processos simulados), mais um teste misto com edição de lotação e recusa ao mesmo tempo. Verificação por mutação: removido o `FOR UPDATE` de `lockEvent`, o teste aceitou 24 compras em lotação 5 e falhou, como deve.

## Gateway assíncrono
- Porta `PaymentGateway.submit(client, charge)`. O simulador grava em `gateway_charges` o resultado e o `respond_at`, **na mesma transação** da compra.
- Um worker consulta a cada 200 ms as cobranças vencidas com `FOR UPDATE SKIP LOCKED` e chama `settleTicket`. Reiniciar o processo não perde resposta.
- `settleTicket` é `UPDATE tickets ... WHERE id = $1 AND status = 'pending'`. Zero linhas significa que o ingresso já chegou a um estado final (I3).
- Atrasos sorteados em 2 a 4,5 s e em 30,5 a 39,5 s: a folga cobre o ciclo do worker e mantém a resposta visível dentro da faixa do brief.
- `GATEWAY_DELAY_SCALE` (padrão 1) encurta os atrasos só em teste.
- O número do cartão não é gravado nem registrado em log; ficam os 4 últimos dígitos.

## Dados
`tickets(id, code único, event_id, user_id nulo, buyer_email, channel, price_cents, status, checked_in_at, created_at)`. CHECK: `checked_in_at` só em confirmado ou estornado.
`gateway_charges(id, ticket_id, card_last4, outcome, respond_at, delivered_at)`.

Código de 8 caracteres em alfabeto sem ambíguos (sem 0, 1, I, L, O, U); colisão gera outro.

## Rotas
`POST /eventos/:id/comprar`, `GET /meus-ingressos`.

## Provê
`purchaseTicket`, `settleTicket`, `countOccupied`, `availableSeats`, `findTicket`, `CARD_NUMBER`.

## Bordas
Cartão aceito só com 16 dígitos ASCII; espaços são removidos na vitrine e não na API. Organizador não compra.

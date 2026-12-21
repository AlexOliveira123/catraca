# F05 Cancelamento: spec

## Decisões
- **Uma transação, sem fila.** `cancelEvent` trava o evento (`FOR UPDATE`), passa a `cancelled` e atualiza os ingressos em um único comando: `confirmed` vira `refunded`, `pending` vira `cancelled`. O limite de 10 segundos é cumprido no commit, e ninguém vê estado intermediário.
- **Corrida com compra.** A compra espera a mesma trava; ao entrar, encontra o evento cancelado.
- **Corrida com o gateway.** `settleTicket` só altera `pending`. Se liquidar antes, o cancelamento relê a linha e trata o status novo; se depois, não encontra `pending`.
- **Corrida com check-in.** O check-in usa `FOR SHARE` no evento, então fica inteiro antes ou inteiro depois.
- `checked_in_at` é preservado no estorno: é histórico. Quem conta check-ins filtra por confirmado.
- **Interface.** Seção na página de gestão, só em evento publicado, com caixa de confirmação obrigatória.
- A cobrança pendente continua no gateway e a resposta é registrada como entregue, sem efeito.

## Rota
`POST /organizador/eventos/:id/cancelar`: 303 para a página; 409 se rascunho ou já cancelado.

## Consome
`lockEvent`, `loadOwnedEvent`, `managementSections` (F02); tabela de ingressos e I3 (F03).

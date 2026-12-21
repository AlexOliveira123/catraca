# F07: contrato

**Pré-requisitos:** produto no ar com a seed, no modo padrão, com as waves 1 a 4 na main; `$KEY` do README.

| Item | Verificação | Esperado |
|---|---|---|
| C-F07-1 | evento novo, lotação 2, R$ 100,00 | Confirmados 0, Pendentes 0, Check-ins 0, Vagas disponíveis 2, Receita R$ 0,00, Estornados 0 |
| C-F07-2 | uma compra pendente pela API | Pendentes 1, Vagas disponíveis 1, Receita R$ 0,00 |
| C-F07-3 | uma compra confirmada na vitrine e uma na API | Confirmados 2, Receita R$ 200,00 |
| C-F07-4 | preço para R$ 150,00, lotação para 3, comprar e confirmar | Confirmados 3, Vagas disponíveis 0, Receita R$ 350,00 |
| C-F07-5 | compra recusada | não entra em número nenhum; a vaga volta |
| C-F07-6 | check-in liberado; repetir o código | Check-ins 1 e continua 1; Confirmados não muda |
| C-F07-7 | cancelar evento com confirmado, confirmado com check-in e pendente | Confirmados, Pendentes, Check-ins e Vagas 0; Receita R$ 0,00; Estornados 2 |
| C-F07-8 | aumentar a lotação | Vagas disponíveis sobe na mesma medida |
| C-F07-9 | API depois do cancelamento: listagem, compra, consulta | ausente; 404 `event_not_available`; `refunded` e `cancelled` |
| C-F07-10 | check-in em evento cancelado: código estornado; código inexistente | `Evento cancelado`; `Ingresso inválido para este evento` |
| C-F07-11 | check-in de ingresso comprado pela API; consultar | `Entrada liberada`; `checkedIn: true` |
| C-F07-12 | `node scripts/fluxo-avaliador.mjs` com o produto no ar | todos os passos de 2 a 16 passam |

## Mapeamento

| Critério do PRD | Itens |
|---|---|
| AC-F07-1 | C-F07-1, C-F07-2, C-F07-3 |
| AC-F07-2 | C-F07-7 |
| CX-F02-F07 | C-F07-4, C-F07-8 |
| CX-F03-F07 | C-F07-4, C-F07-5 |
| CX-F04-F07 | C-F07-2, C-F07-3 |
| CX-F05-F07 | C-F07-7 |
| CX-F06-F07 | C-F07-6 |
| INT-1 | C-F07-9 |
| INT-2 | C-F07-10 |
| INT-3 | C-F07-11 |

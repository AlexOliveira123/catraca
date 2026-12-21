# F06: contrato

**Pré-requisitos:** produto no ar com a seed; evento de A com ingressos confirmado, recusado e pendente; evento de B com ingresso confirmado.

| Item | Verificação | Esperado |
|---|---|---|
| C-F06-1 | código confirmado | `Entrada liberada` |
| C-F06-2 | o mesmo código de novo | `Ingresso já utilizado` |
| C-F06-3 | código recusado; código pendente | `Ingresso não confirmado` nos dois |
| C-F06-4 | código pendente, esperar a aprovação, repetir | `Ingresso não confirmado`; depois `Entrada liberada` |
| C-F06-5 | `ZZZZZZZZ`; vazio; código do evento de B | `Ingresso inválido para este evento` |
| C-F06-6 | `POST` de check-in no evento de A como B, participante e deslogado | 404; 403; login; ingresso segue sem check-in |
| C-F06-7 | `npm test` em `test/checkin.test.ts`: check-ins simultâneos do mesmo código | exatamente uma `Entrada liberada` |
| C-F06-8 | `npm test` no mesmo arquivo: ordem de R10 com situações sobrepostas | sempre a primeira verdadeira da lista |

## Mapeamento

| Critério do PRD | Itens |
|---|---|
| AC-F06-1 | C-F06-1, C-F06-2, C-F06-3, C-F06-5, C-F06-8 |
| AC-F06-2 | C-F06-7 |
| CX-F02-F06 | C-F06-5, C-F06-6 |
| CX-F03-F06 | C-F06-3, C-F06-4 |

`Evento cancelado` por HTTP depende do cancelamento real e é cobrado em INT-2, no contrato de F07. Aqui vale C-F06-8.

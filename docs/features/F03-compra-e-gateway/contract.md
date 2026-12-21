# F03: contrato

**Pré-requisitos:** produto no ar com a seed no modo padrão. Itens de API usam as rotas de F04; antes da wave 4, valem os testes de serviço indicados.

| Item | Verificação | Esperado |
|---|---|---|
| C-F03-1 | participante novo compra com `4000000000000001` | resposta em menos de 1 s; "Meus ingressos" mostra evento, `pendente` e código |
| C-F03-2 | recarregar em até 5 s | `confirmado`, mesmo código |
| C-F03-3 | comprar com `4000000000000002` em lotação 1 | esgotado enquanto pendente; `recusado` em até 5 s e a vaga volta |
| C-F03-4 | comprar com finais `0003` e `0004` | pendente até 30 s; em 40 s, confirmado e recusado |
| C-F03-5 | cartão com outro final, ex. `4242424242424242` | recusado em até 5 s |
| C-F03-6 | cartão `123`, com letras, com 17 dígitos | rejeitado com mensagem; nenhum ingresso criado |
| C-F03-7 | evento lotado: abrir a página e forçar o `POST` | os dois exibem `Ingressos esgotados` |
| C-F03-8 | `npm test` em `test/purchase-concurrency.test.ts` | lotação nunca excedida em rodadas repetidas, com dois pools |
| C-F03-9 | "Meus ingressos" de outro participante | não mostra ingresso alheio |
| C-F03-10 | comprar com `0003`, reiniciar o `app` antes da resposta | confirmado em até 45 s da compra |
| C-F03-11 | comprar, mudar o preço, comprar de novo | cada ingresso guarda o preço do momento da compra |
| C-F03-12 | `POST` de compra em rascunho e deslogado | 404; redirecionamento ao login; nenhum ingresso |
| C-F03-13 | com pendente e confirmado ocupando 2 vagas, editar a lotação para 1 | rejeitado |

## Mapeamento

| Critério do PRD | Itens |
|---|---|
| AC-F03-1 | C-F03-1, C-F03-3 |
| AC-F03-2 | C-F03-2, C-F03-3 |
| AC-F03-3 | C-F03-2 a C-F03-6 |
| AC-F03-4 | C-F03-7 |
| AC-F03-5 | C-F03-8 |
| AC-F03-6 | C-F03-1, C-F03-9 |
| AC-F03-7 | C-F03-10 |
| CX-F01-F03 | C-F03-1, C-F03-9, C-F03-12 |
| CX-F02-F03 | C-F03-11, C-F03-12, C-F03-13 |

# F05: contrato

**Pré-requisitos:** produto no ar com a seed; contas A, B e participante.

| Item | Verificação | Esperado |
|---|---|---|
| C-F05-1 | cancelar evento publicado como A | página mostra Cancelado; sem formulário de edição nem botão de publicar |
| C-F05-2 | cancelar rascunho; cancelar duas vezes | 409; status inalterado |
| C-F05-3 | `POST` de cancelamento como B, participante e deslogado | 404; 403; login; evento continua publicado |
| C-F05-4 | vitrine e página pública do evento cancelado | ausente; 404 |
| C-F05-5 | `POST` direto de edição, publicação e compra em evento cancelado | todos recusados; nada muda |
| C-F05-6 | um ingresso confirmado e um pendente (cartão `0003`); cancelar | em até 10 s, `estornado` e `cancelado` em "Meus ingressos" |
| C-F05-7 | repetir C-F05-6 e esperar 45 s da compra lenta | os dois status não mudam |
| C-F05-8 | `npm test` em `test/cancellation-races.test.ts` | nenhum ingresso `pending` ou `confirmed` em evento cancelado, em rodadas repetidas |

## Mapeamento

| Critério do PRD | Itens |
|---|---|
| AC-F05-1 | C-F05-1, C-F05-2, C-F05-3 |
| AC-F05-2 | C-F05-1, C-F05-4, C-F05-5 |
| AC-F05-3 | C-F05-6 |
| CX-F02-F05 | C-F05-1, C-F05-4, C-F05-5 |
| CX-F03-F05 | C-F05-7, C-F05-8 |

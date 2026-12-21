# F02: contrato

**Pré-requisitos:** produto no ar com a seed; contas dos organizadores A e B e do participante.

| Item | Verificação | Esperado |
|---|---|---|
| C-F02-1 | como A, criar evento válido | página de gestão em URL própria; status Rascunho |
| C-F02-2 | criar com data de ontem; lotação 0, 1.5 e vazia; preço 0 e negativo; nome e local vazios | cada um rejeitado com 422 e mensagem; nada gravado |
| C-F02-3 | editar com data de ontem | rejeitado; dados anteriores mantidos |
| C-F02-4 | vitrine deslogado, antes e depois de publicar | ausente; depois presente |
| C-F02-5 | `GET /eventos/:id` de rascunho | 404 |
| C-F02-6 | editar nome, local, preço e lotação maior | aceito e refletido na vitrine |
| C-F02-7 | com 2 vagas ocupadas, lotação 1; depois 2; depois 3 | rejeitado; aceito; aceito |
| C-F02-8 | como B: lista de eventos, `GET` da URL do evento de A, `POST` de edição e publicação | lista sem o evento; 404 sem nome nem números; nada muda |
| C-F02-9 | a URL do evento de A como participante e deslogado | 403; redirecionamento ao login; nenhum dado do evento |
| C-F02-10 | nome com `<script>` | exibido como texto |

## Mapeamento

| Critério do PRD | Itens |
|---|---|
| AC-F02-1 | C-F02-1, C-F02-2, C-F02-3 |
| AC-F02-2 | C-F02-1, C-F02-4, C-F02-5 |
| AC-F02-3 | C-F02-7 |
| AC-F02-4 | C-F02-1, C-F02-4, C-F02-6 |
| AC-F02-5 | C-F02-8, C-F02-9 |
| CX-F01-F02 | C-F02-8, C-F02-9 |

C-F02-7 usa ingressos reais de F03; antes da wave 3, o teste insere as linhas direto no banco.

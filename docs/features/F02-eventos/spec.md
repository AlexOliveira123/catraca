# F02 Eventos, vitrine e página de gestão: spec

## Decisões
- **Status.** Coluna `status` em `draft`, `published`, `cancelled`, com CHECK. As transições vivem em um lugar; F05 acrescenta a de cancelamento.
- **Validação.** Função pura `parseEventForm(form, now)` para criar e editar; devolve todos os erros de uma vez. O banco repete lotação e preço em CHECK.
- **Edição.** Trava o evento, confere status, conta ocupação e compara com a lotação nova na mesma transação (I1).
- **Preço.** Aceita `100`, `100,00`, `100.00` e `1.234,56`; grava centavos.
- **Data.** `datetime-local` interpretado em UTC-03:00. Dia inexistente (30/02) é erro, não é ajustado.
- **Isolamento.** `loadOwnedEvent` filtra por `id` e `organizer_id` na consulta. Evento alheio e inexistente dão o mesmo 404.
- **Seções.** `managementSections` é a lista de funções que recebem o contexto da página e devolvem HTML.

## Rotas
`GET /`, `GET /eventos/:id`, `GET /organizador`, `GET|POST /organizador/eventos/novo`, `GET|POST /organizador/eventos/:id`, `POST /organizador/eventos/:id/publicar`.

## Provê
`lockEvent`, `listEventsOnSale`, `findEventOnSale`, `loadOwnedEvent`, `renderManagementPage`, `managementSections`, `countOccupied` (fica no módulo de ingressos a partir de F03).

## Bordas
Id com caractere inválido responde 404, não 500. Editar um evento que já começou exige data nova no futuro.

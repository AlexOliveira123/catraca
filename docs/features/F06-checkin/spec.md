# F06 Check-in: spec

## Decisões
- **Regra pura.** `decideCheckin({ ticket, eventId, eventStatus })` devolve um dos cinco resultados na ordem de R10. A ordem é a do código, testada caso a caso, inclusive com mais de uma situação verdadeira.
- **Transação.** Evento `FOR SHARE`, ingresso `FOR UPDATE`, decide, grava `checked_in_at` só em entrada liberada. Dois leitores do mesmo código: o segundo espera e recebe `Ingresso já utilizado`.
- **Código.** Remove espaços das pontas e aceita minúsculas. Vazio ou fora do alfabeto é `Ingresso inválido para este evento`, sem ir ao banco.
- **Evento cancelado.** O campo continua disponível e a lista de R10 decide. Rascunho não tem campo.
- **Resposta.** O `POST` devolve a página de gestão com a mensagem (200), já com os números atualizados.

## Mensagens
`Ingresso inválido para este evento`, `Evento cancelado`, `Ingresso não confirmado`, `Ingresso já utilizado`, `Entrada liberada`.

## Rota
`POST /organizador/eventos/:id/checkin`, campo `code`.

## Consome
`loadOwnedEvent`, `managementSections` (F02); código, status e `checked_in_at` (F03).

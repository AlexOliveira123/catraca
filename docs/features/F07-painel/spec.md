# F07 Painel: spec

## Decisões
- Uma consulta com `COUNT(*) FILTER` e `SUM(...) FILTER` sobre os ingressos do evento. Um único snapshot: os seis números são coerentes entre si.
- Sem tabela de agregados (I4). Com lotação de eventos pequenos, o índice por `event_id` basta.
- Vagas disponíveis vem de `availableSeats` (F03), a mesma função da vitrine e da API.
- Check-ins contam `confirmed` com `checked_in_at`; o ingresso estornado sai da conta.
- Receita soma `price_cents` gravado no ingresso, nunca o preço do evento.
- Seção da página de gestão com `<dl>`; valor em `R$ 1.234,56`.

## Consome
F02 (`managementSections`, lotação, status), F03 (ingressos, `availableSeats`), F04, F05 e F06 pelos dados que gravam.

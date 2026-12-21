# Catraca

Venda de ingressos para eventos pequenos: vitrine, área do organizador, check-in, painel e API de parceiros. MVP construído por agentes a partir do [brief](docs/BRIEF.md).

## Como rodar

**Pré-requisitos:** Docker com Compose v2, Git e a porta 3000 livre. Nenhuma chave de pagamento.

| Comando | O que faz |
|---|---|
| `./catraca up` | constrói, sobe, migra, semeia e só volta quando o produto responde |
| `./catraca down` | derruba tudo; os dados ficam para a próxima subida |
| `./catraca gates` | lint, tipos, consistência dos artefatos e testes, em containers descartáveis |

`./catraca reset` também apaga os dados. Porta ocupada: `CATRACA_PORT=3100 ./catraca up`.

Com o produto no ar e Node 22 no host, `node scripts/fluxo-avaliador.mjs` executa os passos 2 a 16 do Fluxo do avaliador por HTTP, com os atrasos reais (cerca de 2 minutos).

## Endereços

- `$WEB`: http://localhost:3000
- `$API`: http://localhost:3000 (rotas em `/api/partner`)

## Credenciais

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `organizador.a@catraca.test` | `catraca123` |
| Organizador B | `organizador.b@catraca.test` | `catraca123` |
| Participante | `participante@catraca.test` | `catraca123` |

Chave de parceiro (`$KEY`): `catraca-parceiro-local`. São valores de demonstração, válidos só no ambiente local.

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| PRD | [docs/PRD.md](docs/PRD.md) |
| Arquitetura | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Estado do projeto | [docs/state.json](docs/state.json) |
| Guia dos agentes | [AGENTS.md](AGENTS.md) |

Cada pasta tem `spec.md`, `plan.md`, `contract.md` e `reports/`:

- [F01 Fundação, contas e acesso](docs/features/F01-fundacao-e-contas)
- [F02 Eventos, vitrine e gestão](docs/features/F02-eventos)
- [F03 Compra, vagas e gateway](docs/features/F03-compra-e-gateway)
- [F04 API de parceiros](docs/features/F04-api-parceiros)
- [F05 Cancelamento](docs/features/F05-cancelamento)
- [F06 Check-in](docs/features/F06-checkin)
- [F07 Painel](docs/features/F07-painel)

### PRs da wave paralela (wave 4)

| Feature | Branch | PR |
|---|---|---|
| F04 | `feat/f04-api-parceiros` | [#1](https://github.com/AlexOliveira123/catraca/pull/1) |
| F05 | `feat/f05-cancelamento` | [#2](https://github.com/AlexOliveira123/catraca/pull/2) |
| F06 | `feat/f06-checkin` | [#3](https://github.com/AlexOliveira123/catraca/pull/3) |

## Decisões

**Stack.** TypeScript, Fastify e Postgres 16, com HTML renderizado no servidor e sem JavaScript no cliente. O risco do produto está em transação e concorrência, não em interface; um processo e um banco deixam essas regras em um lugar só. Tudo roda em container.

**R07 sob concorrência.** Toda compra trava a linha do evento (`SELECT ... FOR UPDATE`), conta os ingressos pendentes e confirmados em um comando seguinte e só então insere. Vitrine e API usam a mesma função. Editar lotação e cancelar usam a mesma trava, então também não furam a regra. O custo é serializar as vendas de um mesmo evento; eventos diferentes não se bloqueiam. A prova é [um teste](test/purchase-concurrency.test.ts) com 30 compras contra lotação 5 em 15 eventos novos, por dois pools de conexão. Sem a trava, o mesmo teste aceitou 24 compras.

**Gateway assíncrono.** A compra grava, na mesma transação, o ingresso e a resposta futura do gateway com a hora em que ela vence. Um worker entrega as vencidas a cada 200 ms, com `SKIP LOCKED`. Reiniciar o produto não perde resposta. A entrega só altera ingresso `pending`: é por isso que uma aprovação atrasada não ressuscita ingresso de evento cancelado.

**Cancelamento.** Evento e ingressos mudam em uma transação. Não existe intervalo em que o evento esteja cancelado e o ingresso ainda valha.

**Painel.** Calculado dos ingressos a cada leitura, em um comando só. Não há contador para divergir.

**Avaliação isolada.** Cada relatório veio de um subagente de contexto vazio, que recebeu contrato e brief, trabalhou em um clone próprio e exercitou o produto no ar. Ele não corrige código, e quem implementa não escreve relatório.

## Limites conhecidos

- Rascunho criado com data futura pode ser publicado depois que a data passou: R01 fala só em criar e editar.
- A venda não encerra quando o evento começa; o brief não pede.
- O produto usa horário de Brasília (UTC-03:00).

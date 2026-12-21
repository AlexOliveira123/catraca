# AGENTS.md

Porta de entrada dos agentes. A Catraca vende ingressos para eventos pequenos. O desafio do projeto é a fronteira entre features: leia os critérios `CX` e `INT` antes de mexer em qualquer uma.

## Comandos

| Comando | O que faz |
|---|---|
| `./catraca up` | sobe produto e banco em http://localhost:3000, com a seed |
| `./catraca down` | derruba tudo |
| `./catraca gates` | lint, tipos, artefatos e testes em containers descartáveis |
| `./catraca reset` | derruba e apaga os dados |

Para iterar sem Docker: `npm ci`, defina `TEST_DATABASE_URL` com um Postgres 16 onde o usuário crie bancos, e rode `npm run gates`. `GATEWAY_DELAY_SCALE=0.05 ./catraca up` encurta os atrasos do gateway; nunca avalie nesse modo.

## Mapa

| Artefato | Caminho |
|---|---|
| Brief | `docs/BRIEF.md` |
| PRD, waves e critérios | `docs/PRD.md` |
| Arquitetura e convenções | `docs/ARCHITECTURE.md` |
| Spec, plano e contrato | `docs/features/<feature>/` |
| Relatórios de avaliação | `docs/features/<feature>/reports/` |
| Modelo de relatório | `docs/features/REPORT_TEMPLATE.md` |
| Estado do projeto | `docs/state.json` |

## Regras do projeto

1. As invariantes I1 a I5 do PRD não se quebram.
2. Trave o evento antes do ingresso. Conte vagas em comando separado, depois da trava.
3. Não duplique regra: vagas vêm de `availableSeats`, compra de `purchaseTicket`, posse de `loadOwnedEvent`.
4. Todo HTML sai de `html\`\``. Todo SQL usa parâmetros. Número de cartão não vai para banco nem log.
5. Todo teste usa Postgres real via `createTestContext`. Sem mock de banco.
6. Migração aplicada não se edita; crie outra.
7. Textos do brief são literais: não mude pontuação nem maiúsculas.

## Papéis

**Implementador.** Uma feature por sessão, em branch `feat/<id>-<nome>`. Lê PRD, arquitetura e a pasta da feature. Entrega código, testes e gates verdes. Não escreve relatório nem marca a feature como concluída.

**Avaliador.** Sessão nova, sem o histórico do implementador. Sobe o produto no modo padrão, exercita cada item do contrato e grava `reports/<NN>-<hash curto>.md`. Não corrige código. Na dúvida, reprova.

**Corretor.** Recebe só o relatório reprovado e o contrato. Corrige e devolve para uma nova avaliação, em relatório novo.

Relatório commitado não se altera. `docs/state.json` só muda depois do relatório.

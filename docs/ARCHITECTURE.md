# Arquitetura

Monólito modular em TypeScript, Fastify e Postgres. HTML renderizado no servidor, sem JavaScript no cliente.

```
src/
  server.ts            entrada: migra, semeia, sobe HTTP e o worker do gateway
  config.ts            lê e valida o ambiente
  db.ts                pool, withTransaction, migrate
  app.ts               monta o Fastify e registra os módulos
  http/                layout, escape de HTML, sessão, guardas, erros
  accounts/            F01
  events/              F02
  ticketing/           F03: compra, vagas, "Meus ingressos"
  gateway/             F03: porta do gateway, simulador, worker
  partner-api/         F04
  cancellation/        F05
  checkin/             F06
  dashboard/           F07
migrations/            SQL numerado, aplicado em ordem
test/                  node:test contra Postgres real
```

## Convenções

- Cada módulo separa regra e SQL (`service.ts`) de HTTP (`routes.ts`). O serviço recebe `Pool` ou `PoolClient`; não conhece Fastify.
- Erro de regra é valor de retorno (`{ ok: false, reason }`), não exceção. Exceção é defeito.
- A página de gestão (F02) é montada por seções. Uma feature adiciona a sua em `src/events/management-sections.ts`; não edita a página.
- Textos fixados pelo brief ficam em constantes ao lado da regra.
- Todo texto dinâmico passa por `html\`\``, que escapa por padrão.
- Dinheiro é inteiro em centavos. Horário é `timestamptz`; entrada e saída em UTC-03:00.

## Escritas concorrentes

| Operação | Trava |
|---|---|
| comprar | evento `FOR UPDATE`, depois conta e insere |
| editar, publicar, cancelar | evento `FOR UPDATE` |
| check-in | evento `FOR SHARE`, ingresso `FOR UPDATE` |
| liquidar | só o ingresso, `UPDATE ... WHERE status = 'pending'` |

A contagem é um comando separado e posterior à trava. Em `READ COMMITTED` cada comando tem um snapshot novo, então ela enxerga tudo que o dono anterior da trava gravou.

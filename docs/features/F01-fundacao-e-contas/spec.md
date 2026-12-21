# F01 Fundação, contas e acesso: spec

## Decisões
- **Processo único.** O container `app` migra, semeia, serve HTTP e roda o worker. Postgres em outro container, sem porta exposta no host.
- **Subida.** `./catraca up` chama `docker compose up -d --build --wait`; só retorna com o healthcheck verde. O host precisa apenas de Docker.
- **Gates em container.** `./catraca gates` usa um projeto compose separado (`catraca-gates`) com banco descartável. Roda com o produto no ar ou não, sem tocar nos dados dele.
- **Migração.** SQL numerado, tabela `schema_migrations`, sob `pg_advisory_lock`.
- **Senha.** `scrypt` do Node, sal por conta. Sem dependência nativa.
- **Sessão.** Token aleatório de 32 bytes em cookie `HttpOnly`, `SameSite=Lax`; o banco guarda só o SHA-256. Sair apaga a linha.
- **CSRF.** `SameSite=Lax` e rejeição de POST com `Origin` de outro host.
- **Papéis.** `organizer` e `participant`. O cadastro grava `participant` fixo; campo extra no formulário é ignorado.
- **Guardas.** Visitante em `/organizador` vai para o login; participante recebe 403.
- **Seed.** `INSERT ... ON CONFLICT (email) DO UPDATE`, então sempre restaura as credenciais do README.

## Provê
`buildApp`, `withTransaction`, `migrate`, `seed`, `request.user`, `requireOrganizer`, `requireParticipant`, `page()` e `html`.

## Dados
`users(id, name, email único em minúsculas, password_hash, role)` e `sessions(token_hash, user_id, expires_at)`.

## Bordas
E-mail com maiúsculas é a mesma conta. Login não revela se o e-mail existe. `next` do login só aceita caminho local.

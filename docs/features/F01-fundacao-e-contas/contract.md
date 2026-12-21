# F01: contrato

**Pré-requisitos:** Docker, Git; clone limpo; porta 3000 livre. `$WEB` = http://localhost:3000.

| Item | Verificação | Esperado |
|---|---|---|
| C-F01-1 | `./catraca up` | sai com 0; `GET $WEB/` responde 200; nenhum valor de chave de pagamento foi pedido |
| C-F01-2 | entrar com as três contas do README | organizadores chegam a `/organizador`; participante, à vitrine |
| C-F01-3 | `./catraca down` | sai com 0; `$WEB` não responde; `docker ps` sem container `catraca` |
| C-F01-4 | `./catraca up` de novo | sai com 0; as credenciais seguem valendo; continua uma conta por e-mail da seed |
| C-F01-5 | `./catraca gates; echo $?` | testes executados e código 0; nenhum container sobra |
| C-F01-6 | cadastrar conta nova, sair, entrar | entra logado como participante; sair encerra a sessão; login volta a funcionar |
| C-F01-7 | cadastrar e-mail repetido, e-mail mal formado, nome vazio, senha curta | rejeitado com mensagem; nenhuma conta criada |
| C-F01-8 | `POST /cadastro` com `role=organizer` | conta criada como participante; `/organizador` responde 403 |
| C-F01-9 | `GET /organizador` e subendereços como visitante e como participante | visitante é redirecionado a `/entrar`; participante recebe 403 |
| C-F01-10 | `POST` com `Origin: http://outro.example` | 403 |

## Mapeamento

| Critério do PRD | Itens |
|---|---|
| AC-F01-1 | C-F01-1, C-F01-2 |
| AC-F01-2 | C-F01-3, C-F01-4 |
| AC-F01-3 | C-F01-5 |
| AC-F01-4 | C-F01-6, C-F01-7 |
| AC-F01-5 | C-F01-2, C-F01-8 |
| AC-F01-6 | C-F01-9, C-F01-10 |

# PRD: Catraca (MVP)

Fonte: [BRIEF.md](BRIEF.md). As regras R01 a R13 são as do brief e não são reescritas aqui; os critérios dizem como cada uma é comprovada.

## Problema

A primeira tentativa tinha features que passavam sozinhas e falhavam juntas: evento cancelado liberava entrada, o painel somava estorno e um show de 100 lugares vendeu 112. Por isso este PRD trata a fronteira entre features como requisito: cada dependência tem um critério próprio, exercitado com as duas features reais.

## Invariantes do produto

Valem para todas as features. Quem precisar quebrar uma delas muda o PRD antes.

- **I1.** Vagas ocupadas (pendentes + confirmados) nunca passam da lotação. Toda escrita que aumenta a ocupação ou muda lotação ou status do evento trava antes a linha do evento.
- **I2.** Ordem de trava: evento, depois ingresso. Nunca o contrário.
- **I3.** `declined`, `cancelled` e `refunded` são finais. A resposta do gateway só altera ingresso `pending`.
- **I4.** Números derivados (vagas, painel) são calculados dos ingressos na leitura. Não há contador guardado.
- **I5.** Vitrine e API usam o mesmo serviço de compra. Canal é um dado do ingresso, não um caminho de código.

## Features

| ID | Feature | Regras | Wave |
|---|---|---|---|
| F01 | Fundação, contas e acesso | R13 | 1 |
| F02 | Eventos, vitrine e página de gestão | R01, R02, R03, R04, R13 | 2 |
| F03 | Compra, vagas e gateway | R03, R05, R06, R07, R08, R09 | 3 |
| F04 | API de parceiros | R02, R05, R06, R07 | 4 |
| F05 | Cancelamento | R11 | 4 |
| F06 | Check-in | R10 | 4 |
| F07 | Painel | R12 | 5 |

### Consome e provê

| ID | Provê | Consome |
|---|---|---|
| F01 | ambiente (subir, derrubar, gates), seed, sessão com papel (`request.user`), guardas `requireParticipant` e `requireOrganizer`, layout HTML com escape | nada |
| F02 | evento com status `draft`, `published` ou `cancelled`; `lockEvent`; listagem dos eventos à venda; guarda `loadOwnedEvent`; página de gestão extensível por seções | F01: sessão, papéis e contas de organizador |
| F03 | ingresso com status, código, preço pago, canal e `checked_in_at`; `purchaseTicket`; `countOccupied`; liquidação do gateway | F01: conta do participante. F02: evento à venda, lotação, preço, `lockEvent` |
| F04 | três rotas HTTP do contrato fixo | F02: listagem à venda. F03: `purchaseTicket`, leitura do ingresso |
| F05 | transição do evento para `cancelled` e dos ingressos para `refunded` ou `cancelled` | F02: `lockEvent`, guarda, página de gestão. F03: ingressos e a regra de liquidação só em `pending` |
| F06 | marcação de `checked_in_at` e mensagens de R10 | F02: guarda, status do evento, página de gestão. F03: código e status do ingresso |
| F07 | painel do evento | F02: página de gestão, lotação e status. F03: ingressos e preço pago. F04: vendas da API. F05: estornos. F06: check-ins |

### Grafo de dependências

```mermaid
graph LR
  F01 --> F02
  F01 --> F03
  F02 --> F03
  F02 --> F04
  F03 --> F04
  F02 --> F05
  F03 --> F05
  F02 --> F06
  F03 --> F06
  F02 --> F07
  F03 --> F07
  F04 --> F07
  F05 --> F07
  F06 --> F07
```

### Waves

| Wave | Features | Execução |
|---|---|---|
| 1 | F01 | sequencial |
| 2 | F02 | sequencial |
| 3 | F03 | sequencial |
| 4 | F04, F05, F06 | **paralela**, uma branch e um PR por feature |
| 5 | F07 | sequencial |

F04, F05 e F06 não dependem umas das outras, mas se encontram no produto (check-in em evento cancelado, compra pela API em evento cancelado). Esses encontros são os critérios INT, cobrados na wave 5, quando as três já estão na main.

## Critérios de aceite por feature

### F01 Fundação, contas e acesso
- **AC-F01-1.** Um comando sobe o produto de um clone limpo, com a seed carregada e sem chave de pagamento.
- **AC-F01-2.** Um comando derruba tudo; subir de novo funciona, e a seed roda outra vez sem erro nem duplicata.
- **AC-F01-3.** Um comando roda os gates, com testes automatizados, e termina com código 0.
- **AC-F01-4.** Visitante cria conta de participante com nome, e-mail e senha, entra e sai. E-mail repetido ou dado inválido é rejeitado com mensagem.
- **AC-F01-5.** Não existe caminho no produto para criar conta de organizador; as duas contas vêm da seed (R13).
- **AC-F01-6.** Visitante e participante não acessam nenhum endereço sob `/organizador` (R13).

### F02 Eventos, vitrine e página de gestão
- **AC-F02-1.** Criar e editar validam nome, data, local, lotação inteira de no mínimo 1 e preço maior que zero; data de início no passado é rejeitada nos dois casos (R01).
- **AC-F02-2.** Evento nasce rascunho e fica fora da vitrine; depois de publicado, aparece (R02).
- **AC-F02-3.** Lotação menor que as vagas ocupadas é rejeitada; aumentar é aceito (R03).
- **AC-F02-4.** Cada evento tem página de gestão com URL própria, de onde se edita e publica (R04).
- **AC-F02-5.** Organizador só lista e abre os próprios eventos; o endereço direto do evento de outro não mostra nenhum dado dele (R13).

### F03 Compra, vagas e gateway
- **AC-F03-1.** A compra responde sem esperar o gateway; o ingresso nasce pendente e já ocupa vaga (R05, R06).
- **AC-F03-2.** Aprovação leva a confirmado; recusa leva a recusado e libera a vaga (R08).
- **AC-F03-3.** O gateway simulado segue a tabela de finais de cartão e atrasos do brief no modo padrão. Cartão sem 16 dígitos é rejeitado sem criar ingresso (R06).
- **AC-F03-4.** Sem vaga, a vitrine exibe `Ingressos esgotados`, no lugar da compra e como resposta à tentativa (R07).
- **AC-F03-5.** Com N compras simultâneas em evento de lotação L < N, exatamente L são aceitas, em rodadas repetidas (R07).
- **AC-F03-6.** "Meus ingressos" mostra evento, status e código único de cada ingresso do participante, e só dele (R09).
- **AC-F03-7.** Compra pendente é liquidada mesmo que o produto reinicie antes da resposta do gateway (R08).

### F04 API de parceiros
- **AC-F04-1.** As três rotas respondem 401 `unauthorized` sem chave ou com chave inválida, antes de qualquer outra verificação.
- **AC-F04-2.** A listagem traz só eventos à venda, com os campos do contrato e `availableSeats` conforme R05 (R02, R05).
- **AC-F04-3.** A compra responde 202 com `ticketId`, `code` e `status: pending` (R06).
- **AC-F04-4.** Erros da compra na ordem fixa: 422 `invalid_request`, 404 `event_not_available`, 409 `sold_out` (R07).
- **AC-F04-5.** A consulta devolve ingresso de qualquer canal, com `eventId`, `status` e `checkedIn`; inexistente responde 404 `ticket_not_found`.

### F05 Cancelamento
- **AC-F05-1.** Só evento publicado pode ser cancelado, e só pelo dono (R11).
- **AC-F05-2.** O evento cancelado sai da vitrine, não vende, não é editado nem republicado (R11).
- **AC-F05-3.** Em até 10 segundos, confirmados ficam estornados e pendentes ficam cancelados (R11).

### F06 Check-in
- **AC-F06-1.** Cada situação de R10 exibe a mensagem exata, na ordem da lista (R10).
- **AC-F06-2.** Dois check-ins simultâneos do mesmo código liberam uma única entrada (R10).

### F07 Painel
- **AC-F07-1.** A página de gestão mostra Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita e Estornados com as definições de R12 (R12).
- **AC-F07-2.** Em evento cancelado, Confirmados, Pendentes, Check-ins, Vagas disponíveis e Receita são zero (R05, R12).

## Critérios cross-feature

Um por aresta do grafo, no mínimo.

- **CX-F01-F02.** Um organizador da seed entra, cria um evento e só ele o vê; o outro organizador da seed recebe 404 no endereço direto (R13).
- **CX-F01-F03.** Um participante recém-cadastrado compra na vitrine e o ingresso aparece nos "Meus ingressos" dele; visitante é levado ao login (R06, R09).
- **CX-F02-F03.** Compra só é aceita em evento publicado; reduzir a lotação abaixo dos ingressos pendentes mais confirmados é rejeitado; mudar o preço não altera o valor já pago (R02, R03, R05).
- **CX-F02-F04.** O evento publicado na página de gestão aparece na API com o mesmo nome, preço e horário; o rascunho não aparece (R02).
- **CX-F03-F04.** Compras da vitrine e da API disputam a mesma lotação; 30 compras simultâneas pela API em lotação 5 dão 5 respostas 202 e 25 respostas 409; ingresso da vitrine é consultável pela API (R05, R07).
- **CX-F02-F05.** Cancelar pela página de gestão tira o evento da vitrine e bloqueia edição e publicação, inclusive por requisição direta (R11).
- **CX-F03-F05.** Resposta do gateway que chega depois do cancelamento não muda nenhum status, e nenhuma compra concorrente sobrevive pendente ou confirmada em evento cancelado (R08, R11).
- **CX-F02-F06.** O check-in vive na página de gestão e respeita a dona do evento; código de outro evento é `Ingresso inválido para este evento` (R04, R10, R13).
- **CX-F03-F06.** Código emitido na compra é aceito no check-in só depois de o gateway aprovar; pendente e recusado dão `Ingresso não confirmado` (R08, R09, R10).
- **CX-F02-F07.** Alterar a lotação na gestão muda Vagas disponíveis no painel (R03, R12).
- **CX-F03-F07.** A receita soma o preço vigente em cada compra, mesmo depois de mudança de preço, e ignora pendentes e recusados (R03, R12).
- **CX-F04-F07.** Venda pela API entra no painel igual à da vitrine (R12).
- **CX-F05-F07.** Depois do cancelamento, a receita zera e os antigos confirmados aparecem só em Estornados (R11, R12).
- **CX-F06-F07.** Entrada liberada soma 1 em Check-ins sem mudar Confirmados; check-in recusado não soma (R10, R12).

### Encontros da wave paralela

- **INT-1 (F04 × F05).** Evento cancelado some da listagem da API, a compra responde 404 `event_not_available` e a consulta devolve `refunded` ou `cancelled` (R11).
- **INT-2 (F05 × F06).** Em evento cancelado, código válido no check-in resulta em `Evento cancelado`, nunca em entrada liberada; código inexistente continua inválido (R10, R11).
- **INT-3 (F04 × F06).** Ingresso comprado pela API passa no check-in e a consulta passa a trazer `checkedIn: true` (R10).

## Fora de escopo

- Deploy e qualquer ambiente além do local.
- Gateway real, e-mail e notificações.
- App mobile e qualidade visual.
- Cadastro de organizador pelo produto.
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência pelo participante.
- Atualização em tempo real; recarregar a página basta.
- Fuso configurável: o produto usa o horário de Brasília (UTC-03:00).
- Despublicar evento e excluir rascunho: o brief não pede.
- Encerrar a venda quando o evento começa: o brief define "à venda" só por publicado e não cancelado.

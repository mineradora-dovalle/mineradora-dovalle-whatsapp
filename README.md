# Bot WhatsApp — Mineradora DoValle

Bot gratuito de direcionamento da Mineradora DoValle via WhatsApp Cloud API (Meta), em Node.js + Express.

## Como funciona

O número principal só direciona. O cliente manda "oi" e o bot mostra uma lista com os 6 setores. O cliente escolhe o setor e recebe um botão com o NOME do setor, que abre direto o WhatsApp daquele setor (wa.me).

## Setores

| Setor | WhatsApp |
| --- | --- |
| Almoxarifado | (11) 96120-2582 |
| Comercial | (11) 91313-2665 |
| Financeiro | (11) 98966-2213 |
| RH | (11) 98962-8702 |
| Faturamento | (11) 94576-8698 |
| Vendas | (11) 92787-0408 |

## Variáveis de ambiente

| Variável | Descrição |
| --- | --- |
| `WHATSAPP_TOKEN` | Token permanente da Meta (usuário do sistema) |
| `PHONE_NUMBER_ID` | ID do número de telefone (`1577613742096924`) |
| `VERIFY_TOKEN` | Token de verificação do webhook (`dovalle-verificar`) |
| `APP_SECRET` | Opcional, mas recomendado (App Secret da Meta) |
| `PORT` | Porta local (padrão `3000`; o Render define a dele sozinho) |

Copie `.env.example` para `.env` no ambiente local. Nunca suba o `.env` para o Git.

## Rodando localmente

```bash
npm install
npm start
```

## Deploy no Render (plano Free)

- Build Command: `npm install`
- Start Command: `npm start`
- Cadastre as variáveis `WHATSAPP_TOKEN`, `PHONE_NUMBER_ID`, `VERIFY_TOKEN` (e `APP_SECRET`, opcional) no painel do serviço.

Depois do deploy, configure o webhook na Meta for Developers apontando para:

```
https://SEU-DOMINIO/webhook
```

## Teste

Envie "oi" para o número do WhatsApp e confira se a lista de setores aparece.

## Contagem

O bot conta quantas vezes cada setor foi escolhido (lista, botão, número 1–6 ou nome digitado) e quantas vezes a lista foi enviada. Veja em `GET /contagem`. São só números — nenhum telefone nem conteúdo de mensagem.

## Custo

Custo zero até 1000 respostas/mês (limite gratuito da WhatsApp Cloud API).

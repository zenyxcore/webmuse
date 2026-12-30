# WebMuse

## Pagamentos, Pix e notificação de venda

Configure as variáveis listadas em [.env.example](.env.example) no projeto WebMuse da Vercel. Valores secretos nunca entram no repositório nem no navegador.

- `VALIDAPAY_ENV=production`: checkout real, com `VALIDAPAY_CLIENT_ID`, `VALIDAPAY_CLIENT_SECRET` e `VALIDAPAY_PUBLIC_ID`.
- `VALIDAPAY_ENV=sandbox`: usa os endereços de sandbox e as credenciais `VALIDAPAY_SANDBOX_*`. Se nenhum par dedicado existir, usa o par genérico com o OAuth de sandbox; nunca troca para endpoints de produção.
- Pix precisa de `charges/write charges/read`. A simulação de pagamento de sandbox precisa também de `wallet/write`. O Public ID é usado só no cartão.
- Telegram usa `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID`. As notificações sandbox são identificadas como teste, e não disparam Meta CAPI.
- Webhook: `https://webmusebr.vercel.app/api/webhook`, evento `payment.success`. Configure `VALIDAPAY_WEBHOOK_SECRET` em produção e `VALIDAPAY_SANDBOX_WEBHOOK_SECRET` em sandbox. Use o segredo fornecido pela Validapay para cada ambiente.
- Depois de alterar variáveis, faça um novo deployment. Ter o target Production na Vercel não significa que a API é real: quem define isso é `VALIDAPAY_ENV`.

## Fluxo Pix

O checkout mostra valor, três passos, QR Code e código Copia e Cola. O botão confirma a cópia apenas quando a operação funciona. O status é consultado no servidor; o acesso aparece quando a Validapay confirma PAID. O webhook e a consulta de status verificam a cobrança na API antes de notificar a venda.

A cobrança Pix tem validade de 15 minutos. Nenhum dado de cartão é armazenado neste repositório.

## Teste operacional autorizado

A rota `POST /api/pix-test` só funciona com `VALIDAPAY_ENV=sandbox` e com o header `x-test-secret` igual à env `WEBMUSE_TEST_SECRET`. Recebe `{action:"pay", chargeId:"cha_..."}` para confirmar um Pix de sandbox criado pelo WebMuse; `action:"notify"` verifica PAID na API antes de testar o Telegram. Não funciona em produção.

Ao concluir: volte `VALIDAPAY_ENV` para `production`, esvazie/remova `WEBMUSE_TEST_SECRET` e faça um novo deployment. O endpoint retorna 404 quando desativado.

## Limite conhecido das notificações

A deduplicação atual é em memória, por instância serverless. Webhook e polling não oferecem garantia de entrega única entre instâncias; para isso, use um registro persistente por cobrança e canal.

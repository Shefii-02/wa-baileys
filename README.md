# button-gateway

Baileys-only service that sends **button / list** WhatsApp messages from a normal number (no Cloud API) for Teamzo's flow builder. Inbox, history and media stay on the whatsapp-web.js OpenWA (`backend-node`).

## Run
```
cp .env.example .env   # set GATEWAY_API_KEY, GATEWAY_WEBHOOK_URL, GATEWAY_WEBHOOK_SECRET
npm i && npm run build && npm start      # :3100
npm test
```
Laravel `.env`: `BAILEYS_GATEWAY_URL`, `BAILEYS_GATEWAY_KEY` (= GATEWAY_API_KEY), `BAILEYS_GATEWAY_WEBHOOK_SECRET` (= GATEWAY_WEBHOOK_SECRET). Run the `companies` migration `2027_01_12_000001`.

## API (header `X-API-Key`)
`POST /sessions {id}` · `GET /sessions` · `GET /sessions/:id` (state + QR data-URL) · `DELETE /sessions/:id`
`POST /sessions/:id/send/text {to,text}` · `POST /sessions/:id/send/interactive {to, payload, allowFallback?}` — `payload` is the Cloud-style message `FlowMessageBuilder` produces.
Response `mode`: `text` (default) = options sent as a numbered list ("1. Today" — the customer replies "1" or the title); `native` only with `GATEWAY_NATIVE_BUTTONS=1`, and only meaningful with a WhatsApp library build that can create real button/list messages (the installed `@whiskeysockets/baileys` 7.0.0-rc14 cannot: it would send the plain text without the options).

## Webhook → Laravel (`X-Signature: sha256=<hmac>`)
`{type:'reply', session, chatId, messageId, buttonId, title, via:'native'|'text'}` and `{type:'status', session, state}`.

## Known limits
Not tested on a real phone. Unofficial client: ban risk; buttons may not render. Pending-option memory for typed replies is in-memory (lost on restart). `@lid` chat ids may not match the pending map.

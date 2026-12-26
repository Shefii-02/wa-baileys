export const config = {
  port: Number(process.env.PORT ?? 3100),
  apiKey: process.env.GATEWAY_API_KEY ?? '',
  webhookUrl: process.env.GATEWAY_WEBHOOK_URL ?? '',
  webhookSecret: process.env.GATEWAY_WEBHOOK_SECRET ?? '',
  // The installed WhatsApp library cannot build real button / list messages (it would send the plain text only), so options go out as a numbered text.
  // Set GATEWAY_NATIVE_BUTTONS=1 only after switching to a library build that can.
  nativeButtons: process.env.GATEWAY_NATIVE_BUTTONS === '1',
  dataDir: process.env.DATA_DIR ?? './data',
}

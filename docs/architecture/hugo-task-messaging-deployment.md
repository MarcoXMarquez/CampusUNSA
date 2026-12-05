# Hugo Task Messaging Deployment

The PWA and both messaging channels use the same student-owned assignment records. Run the pilot on a staging deployment of the feature branch with a continuously running FastAPI service and isolated student fixtures. A student must bind each channel from CampusUNSA. Telegram uses the chat identifier. WhatsApp uses the verified recipient number and a separately configured sender number.

## Telegram

1. Create the bot through BotFather. Keep the Bot API token in the backend secret store. The bot has its own username.
2. Set TELEGRAM_BOT_USERNAME, TELEGRAM_BOT_TOKEN, and TELEGRAM_WEBHOOK_SECRET in the backend deployment. Use a strong webhook secret.
3. Register the HTTPS webhook at /api/v1/webhooks/telegram through Telegram's Bot API with the same secret. Subscribe to private message updates.
4. Open the bot through the PWA's linking flow. The chat menu shows pending tasks, today's tasks, this week's tasks, task creation and task lookup.

## WhatsApp Cloud API

1. Reserve and verify the service sender in Meta's WhatsApp Business configuration. Collect messaging opt-in from the pilot participants.
2. Configure WHATSAPP_PROVIDER=cloud, WHATSAPP_BOT_NUMBER, WHATSAPP_CLOUD_PHONE_ID, WHATSAPP_CLOUD_API_VERSION, WHATSAPP_CLOUD_ACCESS_TOKEN, WHATSAPP_CLOUD_APP_SECRET, and WHATSAPP_CLOUD_VERIFY_TOKEN. Use a supported Graph API version for the Meta app and store credential values in the deployment's secret store.
3. Register /api/v1/webhooks/whatsapp-cloud as the HTTPS callback for WhatsApp message events. Supply the same verification token. Incoming events are authenticated against the app secret and filtered to the configured phone identifier.
4. Link each participant through the existing PWA deep link. The user sends the six-digit code to the sender chat. The backend keeps the existing 300-second expiry.
5. Submit a utility template using the Spanish locale configured in WHATSAPP_CLOUD_TEMPLATE_LANGUAGE. The four positional body parameters are task title, course, local deadline, and the assignment link or app guidance. Use the approved name as WHATSAPP_CLOUD_REMINDER_TEMPLATE only after confirming the pilot's billing allowance. Leaving it blank keeps Cloud reminders disabled while replies work.
6. Start with a single authorized recipient. Check the delivery status in Meta and reconcile billable deliveries before increasing the audience. Telegram and the PWA can support the pilot while Cloud template approval is pending.

### Utility template draft

Submit a Spanish template in Meta WhatsApp Manager with category `UTILITY`. Confirm that the template is approved in the configured language before setting `WHATSAPP_CLOUD_REMINDER_TEMPLATE`. The text below is the proposed message shown to students.

```text
Recordatorio de CampusUNSA sobre una entrega pendiente.

Tarea: {{1}}
Curso: {{2}}
Fecha límite: {{3}}
Enlace o indicación: {{4}}

Abre CampusUNSA para consultar el estado de esta entrega.
```

Use synthetic review examples in this exact order: `Informe de laboratorio`, `Redes`, `10/12 a las 18:00 (hora de Lima)`, `Consulta tu tablero en CampusUNSA.`

Evolution remains available for environments that use the existing gateway. Deploy only one WhatsApp provider per backend. Switch providers after draining the existing WhatsApp queue. The legacy secretarial outbound worker is tied to Evolution and is not started in Cloud mode.

## Acceptance checks

- Create a task with all PWA fields in each chat and verify the same values and the correct channel origin in the board.
- Query synchronized Classroom and DUTIC tasks, including an assignment with instructions and a link.
- Verify real reminder delivery for a linked pending task just inside the 24-hour window, without an active WhatsApp service conversation. Verify that completed tasks are skipped and that polling again does not send a second WhatsApp reminder for the same deadline.
- Verify a second account cannot query the pilot student's tasks. Keep the tested recipient data and provider credentials out of repository artifacts.

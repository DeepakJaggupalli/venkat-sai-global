import { z } from "zod";

/**
 * Telegram job alerts: the webhook update shape (only what the bot reads; anything else is ignored) and the admin
 * connect form. Client-safe.
 */

const chatSchema = z.object({ id: z.number().int(), type: z.string().max(20) });
const fromSchema = z.object({ language_code: z.string().max(35).optional() }).optional();

export const telegramUpdateSchema = z.object({
  update_id: z.number().int(),
  message: z
    .object({
      message_id: z.number().int(),
      chat: chatSchema,
      from: fromSchema,
      text: z.string().max(4096).optional(),
    })
    .optional(),
  callback_query: z
    .object({
      id: z.string().min(1).max(100),
      from: fromSchema,
      message: z.object({ message_id: z.number().int(), chat: chatSchema }).optional(),
      data: z.string().max(64).optional(),
    })
    .optional(),
});

export type TelegramUpdate = z.infer<typeof telegramUpdateSchema>;

/** A token from @BotFather looks like 123456789:AAE... (digits, a colon, then letters, digits, _ and -). */
export const connectBotSchema = z.object({
  botToken: z
    .string()
    .trim()
    .min(1, "Paste the bot token from @BotFather")
    .max(100, "This does not look like a bot token")
    .regex(/^\d{5,16}:[A-Za-z0-9_-]{30,80}$/, "This does not look like a bot token. Copy the whole token from @BotFather."),
});

export type ConnectBotInput = z.infer<typeof connectBotSchema>;

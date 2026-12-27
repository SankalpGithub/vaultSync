import { email, z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().default(3000),
  CLIENT_URLS: z.string(),
  FRONTEND_URL: z.string(),
  MONGO_URI: z.string(),
  JWT_SECRET: z.string(),
  SECRET_ENCRYPTION_KEY: z
    .string()
    .regex(
      /^[0-9a-fA-F]{64}$/,
      "SECRET_ENCRYPTION_KEY must be a 32-byte key encoded as 64 hexadecimal characters",
    ),
  NODE_ENV: z.enum(["development", "production", "test"]),
  GOOGLE_USER: z.string(),
  MJ_APIKEY_PUBLIC: z.string(),
  MJ_APIKEY_PRIVATE: z.string(),
});

export default schema;

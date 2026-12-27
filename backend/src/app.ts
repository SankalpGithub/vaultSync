import express from "express";
import type { Express } from "express";
import { httpLoggerMiddleware } from "./middlewares/reqLogger.middleware.js";
import { errorMiddleware } from "./middlewares/errorHandler.middleware.js";
import helmet from "helmet";
import router from "./routes/root.routes.js";
import cookieParser from "cookie-parser";
import cors from "cors";
import { env } from "node:process";
import { logger } from "./utils/logger.js";

const app: Express = express();
const frontendUrl = env.FRONTEND_URL;

logger.info({
  message: `url: ${frontendUrl}`,
});

const allowedOrigins =
  process.env.CLIENT_URLS?.split(",").map((url) => url.trim()) ?? [];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      callback(new Error("CORS origin not allowed"));
    },
    credentials: true,
  }),
);

app.use(express.json());
app.use(cookieParser());
app.use(helmet());
app.use(httpLoggerMiddleware);

app.use("/api/v1", router);
app.use(errorMiddleware);

export default app;

import { Redis } from "ioredis";

export const redis = new Redis(process.env.REDIS_URL || "redis://localhost:63790", {
  lazyConnect: true,
  connectTimeout: 2000,
  maxRetriesPerRequest: 1,
});

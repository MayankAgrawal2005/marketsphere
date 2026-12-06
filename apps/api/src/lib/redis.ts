import { Redis } from "ioredis";
import { getEnv } from "../config/env.js";
import { logger } from "./logger.js";

let redisClient: Redis | null = null;
let redisAvailable = false;

export function getRedis(): Redis | null {
  if (redisClient) return redisClient;

  const env = getEnv();
  try {
    const useTls = env.REDIS_URL.startsWith("rediss://");
    redisClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      lazyConnect: true,
      ...(useTls ? { tls: { rejectUnauthorized: true } } : {}),
      retryStrategy(times: number) {
        if (times > 3) return null;
        return Math.min(times * 250, 1500);
      },
    });

    redisClient.on("ready", () => {
      redisAvailable = true;
    });
    redisClient.on("error", (err: Error) => {
      redisAvailable = false;
      if (env.NODE_ENV !== "test") {
        logger.warn({ err: err.message }, "Redis connection unavailable; using fallback");
      }
    });

    void redisClient.connect().catch(() => {
      redisAvailable = false;
    });
  } catch {
    redisAvailable = false;
  }

  return redisClient;
}

export function isRedisAvailable(): boolean {
  return redisAvailable;
}

export async function getCachedJson<T>(key: string): Promise<T | null> {
  const client = getRedis();
  if (!client || !redisAvailable) return null;
  try {
    const raw = await client.get(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function setCachedJson(key: string, value: unknown, ttlSeconds = 60): Promise<void> {
  const client = getRedis();
  if (!client || !redisAvailable) return;
  try {
    await client.set(key, JSON.stringify(value), "EX", ttlSeconds);
  } catch {
    // Cache write failures must never break business operations
  }
}

export async function invalidateCachePrefix(prefix: string): Promise<void> {
  const client = getRedis();
  if (!client || !redisAvailable) return;
  try {
    const keys = await client.keys(`${prefix}*`);
    if (keys.length > 0) {
      await client.del(...keys);
    }
  } catch {
    // Non-fatal
  }
}

export async function closeRedis(): Promise<void> {
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch {
      redisClient.disconnect();
    }
    redisClient = null;
    redisAvailable = false;
  }
}

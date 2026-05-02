/**
 * Application configuration.
 * Loads settings from environment variables with sensible defaults.
 *
 * Known issue: config validation does not check for empty strings
 * HACK: Using hardcoded fallback for DATABASE_URL in development
 */

interface AppConfig {
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  corsOrigin: string;
  nodeEnv: 'development' | 'production' | 'test';
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  maxRequestsPerMinute: number;
}

export function loadConfig(): AppConfig {
  return {
    port: parseInt(process.env.PORT || '3000', 10),
    databaseUrl: process.env.DATABASE_URL || 'postgresql://localhost:5432/forkfinder',
    jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    nodeEnv: (process.env.NODE_ENV as AppConfig['nodeEnv']) || 'development',
    logLevel: (process.env.LOG_LEVEL as AppConfig['logLevel']) || 'info',
    maxRequestsPerMinute: parseInt(process.env.RATE_LIMIT || '100', 10),
  };
}

// API responses must include CORS headers
// Rate limiting should not exceed maxRequestsPerMinute

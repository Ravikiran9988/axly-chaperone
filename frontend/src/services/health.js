import { apiClient } from './api';

export const HEALTH_PROBE_TIMEOUT_MS = 60000;

export async function getHealthStatus({ timeout = HEALTH_PROBE_TIMEOUT_MS, signal } = {}) {
  const start = performance.now();
  const { data } = await apiClient.get('/health', {
    skipAuth: true,
    suppressUnauthorizedHandler: true,
    timeout,
    signal,
  });
  const latencyMs = Math.round(performance.now() - start);
  return { ...data, latencyMs };
}

export async function getReadinessStatus({ timeout = HEALTH_PROBE_TIMEOUT_MS, signal } = {}) {
  try {
    const { data } = await apiClient.get('/ready', {
      skipAuth: true,
      suppressUnauthorizedHandler: true,
      timeout,
      signal,
    });
    return { ...data, httpStatus: 200 };
  } catch (err) {
    if (err.status === 503) {
      return {
        status: 'not_ready',
        service: 'AXLY Chaperone',
        database: 'unavailable',
        httpStatus: 503,
      };
    }
    throw err;
  }
}

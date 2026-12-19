import { apiClient, cleanParams } from './api';

export async function listAdminUsers() {
  const { data } = await apiClient.get('/api/v1/auth/users');
  return data;
}

export async function createAdminUser(payload) {
  const { data } = await apiClient.post('/api/v1/auth/users', payload);
  return data;
}

export async function updateAdminUser(userId, payload) {
  const { data } = await apiClient.patch(
    `/api/v1/auth/users/${encodeURIComponent(userId)}`,
    payload
  );
  return data;
}

export async function deleteAdminUser(userId) {
  const { data } = await apiClient.delete(
    `/api/v1/auth/users/${encodeURIComponent(userId)}`
  );
  return data;
}

export async function listAdminSessions(params = {}) {
  const { data } = await apiClient.get('/api/v1/auth/sessions', {
    params: cleanParams(params),
  });
  return data;
}

export async function revokeUserSessions(userId) {
  const { data } = await apiClient.post(
    `/api/v1/auth/users/${encodeURIComponent(userId)}/revoke-sessions`
  );
  return data;
}

export async function revokeAdminSession(sessionId) {
  const { data } = await apiClient.post(
    `/api/v1/auth/sessions/${encodeURIComponent(sessionId)}/revoke`
  );
  return data;
}

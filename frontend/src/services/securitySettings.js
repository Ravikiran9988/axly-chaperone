import { apiClient } from './api';

export async function fetchSecuritySettings() {
  const { data } = await apiClient.get('/api/v1/security-settings');
  return data;
}

export async function updateSecuritySettings(payload) {
  const { data } = await apiClient.patch('/api/v1/security-settings', payload);
  return data;
}

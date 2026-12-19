import { apiClient } from './api';

export async function fetchSuperAdminDashboard() {
  const { data } = await apiClient.get('/api/v1/dashboards/super-admin');
  return data;
}

export async function fetchNormalAdminDashboard() {
  const { data } = await apiClient.get('/api/v1/dashboards/normal-admin');
  return data;
}

import { useQuery } from '@tanstack/react-query';
import { fetchNormalAdminDashboard, fetchSuperAdminDashboard } from '../services/dashboards';

export function useSuperAdminDashboardQuery(options = {}) {
  return useQuery({
    queryKey: ['dashboards', 'super-admin'],
    queryFn: fetchSuperAdminDashboard,
    ...options,
  });
}

export function useNormalAdminDashboardQuery(options = {}) {
  return useQuery({
    queryKey: ['dashboards', 'normal-admin'],
    queryFn: fetchNormalAdminDashboard,
    ...options,
  });
}

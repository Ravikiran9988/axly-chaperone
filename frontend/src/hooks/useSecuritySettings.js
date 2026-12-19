import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchSecuritySettings, updateSecuritySettings } from '../services/securitySettings';

export function useSecuritySettingsQuery(options = {}) {
  return useQuery({
    queryKey: ['security-settings'],
    queryFn: fetchSecuritySettings,
    ...options,
  });
}

export function useUpdateSecuritySettingsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateSecuritySettings,
    onSuccess: (updated) => {
      queryClient.setQueryData(['security-settings'], updated);
      queryClient.invalidateQueries({ queryKey: ['dashboards'] });
    },
  });
}

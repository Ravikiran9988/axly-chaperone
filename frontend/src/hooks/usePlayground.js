import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { executePlaygroundPrompt, getPlaygroundStatus } from '../services/playground';

export function usePlaygroundStatusQuery(options = {}) {
  return useQuery({
    queryKey: ['playground', 'status'],
    queryFn: getPlaygroundStatus,
    staleTime: 15000,
    ...options,
  });
}

export function useExecutePlaygroundMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: executePlaygroundPrompt,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['approvals'] });
      queryClient.invalidateQueries({ queryKey: ['audit-events'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

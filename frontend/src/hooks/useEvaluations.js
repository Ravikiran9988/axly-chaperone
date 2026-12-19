import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchAttackCategories,
  getEvaluationRun,
  listEvaluationResults,
  listEvaluationRuns,
  startEvaluationRun,
} from '../services/evaluations';

export function useAttackCategoriesQuery(options = {}) {
  return useQuery({
    queryKey: ['evaluation-categories'],
    queryFn: fetchAttackCategories,
    staleTime: 300_000,
    ...options,
  });
}

export function useEvaluationRunsQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: ['evaluation-runs', params],
    queryFn: () => listEvaluationRuns(params),
    ...options,
  });
}

export function useEvaluationRunQuery(runId, options = {}) {
  return useQuery({
    queryKey: ['evaluation-run', runId],
    queryFn: () => getEvaluationRun(runId),
    enabled: Boolean(runId),
    ...options,
  });
}

export function useEvaluationResultsQuery(runId, params = {}, options = {}) {
  return useQuery({
    queryKey: ['evaluation-results', runId, params],
    queryFn: () => listEvaluationResults(runId, params),
    enabled: Boolean(runId),
    ...options,
  });
}

export function useStartEvaluationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: startEvaluationRun,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['evaluation-runs'] });
      queryClient.invalidateQueries({ queryKey: ['dashboards'] });
    },
  });
}

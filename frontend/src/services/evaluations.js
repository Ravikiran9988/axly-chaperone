import { apiClient, assertPaginatedResponse, cleanParams } from './api';

export async function fetchAttackCategories() {
  const { data } = await apiClient.get('/api/v1/evaluations/categories');
  return data;
}

export async function startEvaluationRun(payload) {
  const { data } = await apiClient.post('/api/v1/evaluations/runs', payload);
  return data;
}

export async function listEvaluationRuns(params = {}) {
  const { data } = await apiClient.get('/api/v1/evaluations/runs', {
    params: cleanParams(params),
  });
  return assertPaginatedResponse(data);
}

export async function getEvaluationRun(runId) {
  const { data } = await apiClient.get(`/api/v1/evaluations/runs/${encodeURIComponent(runId)}`);
  return data;
}

export async function listEvaluationResults(runId, params = {}) {
  const { data } = await apiClient.get(
    `/api/v1/evaluations/runs/${encodeURIComponent(runId)}/results`,
    {
      params: cleanParams(params),
    }
  );
  return assertPaginatedResponse(data);
}

export async function getEvaluationMetrics(runId) {
  const { data } = await apiClient.get(
    `/api/v1/evaluations/runs/${encodeURIComponent(runId)}/metrics`
  );
  return data;
}

export async function exportEvaluationReport(runId, format = 'json') {
  const response = await apiClient.get(
    `/api/v1/evaluations/runs/${encodeURIComponent(runId)}/export`,
    {
      params: { format },
      responseType: format === 'markdown' ? 'text' : 'json',
    }
  );
  return {
    content:
      format === 'markdown'
        ? response.data
        : JSON.stringify(response.data, null, 2),
    mimeType:
      format === 'markdown'
        ? 'text/markdown;charset=utf-8'
        : 'application/json;charset=utf-8',
    filename: `chaperone-evaluation-${runId}.${format === 'markdown' ? 'md' : 'json'}`,
  };
}

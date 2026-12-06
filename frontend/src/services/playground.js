import { apiClient, API_TIMEOUT_MS } from './api';

export async function getPlaygroundStatus() {
  const { data } = await apiClient.get('/api/v1/playground/status');
  return data;
}

export async function executePlaygroundPrompt({ agentId, prompt, maxTurns = 6 }) {
  const { data } = await apiClient.post(
    '/api/v1/playground/execute',
    {
      agent_id: agentId,
      prompt,
      max_turns: maxTurns,
    },
    {
      // Multi-turn Groq + MCP execution can exceed the standard 15s CRUD timeout.
      timeout: Math.max(API_TIMEOUT_MS, 60000),
    }
  );
  return data;
}

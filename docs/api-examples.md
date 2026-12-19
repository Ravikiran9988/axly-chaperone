# API & MCP Integration Examples

This guide shows request shapes implemented by AXLY Chaperone. Examples use a local development server at http://127.0.0.1:8000. Replace IDs, keys, credentials, and paths with values from your own environment.

> **Security note:** these examples use development credentials. Never paste live keys into source code, commit them, or include them in prompts. Store agent keys in a secret manager or protected environment variable.

## 1. Authenticate as an administrator

The governance API uses named administrator accounts and server-managed cookie sessions. State-changing admin requests also require the CSRF token returned by login.

Run in PowerShell after starting the backend:

~~~powershell
$BaseUrl = "http://127.0.0.1:8000"
$Session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$AdminPassword = Read-Host "Administrator password"

$LoginBody = @{ username = "secadmin"; password = $AdminPassword } | ConvertTo-Json
$Login = Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/v1/auth/login" -WebSession $Session -ContentType "application/json" -Body $LoginBody
$AdminHeaders = @{ "X-CSRF-Token" = $Login.csrf_token }

Write-Host "Authenticated role:" $Login.role
~~~

The session cookie is stored in $Session; do not copy it into application code. Use the same $Session for subsequent administrator requests.

## 2. Register an agent

Agent registration requires a super_admin session. The API returns the raw agent key **once**; capture it immediately and do not print or commit it.

~~~powershell
$AgentBody = @{ name = "readme-demo-agent"; description = "Agent used for the API quick-start example" } | ConvertTo-Json
$Agent = Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/v1/agents" -WebSession $Session -Headers $AdminHeaders -ContentType "application/json" -Body $AgentBody
$AgentId = $Agent.id
$AgentKey = $Agent.api_key

# Keep $AgentKey private. It is intentionally not returned by later GET requests.
~~~

## 3. Register a tool and a least-privilege policy

The following registers the sandboxed file adapter and permits this agent to write only under documents/.

~~~powershell
$ToolBody = @{
  name = "file_tool"
  description = "Sandboxed file read, write, and list adapter"
  category = "filesystem"
  risk_level = "medium"
  enabled = $true
} | ConvertTo-Json
$Tool = Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/v1/tools" -WebSession $Session -Headers $AdminHeaders -ContentType "application/json" -Body $ToolBody

$PolicyBody = @{
  name = "readme-demo-write-documents"
  description = "Allow this agent to write in its approved documents scope"
  agent_id = $AgentId
  tool_name = "file_tool"
  action = "write"
  resource_scope = "documents/*"
  decision = "allow"
  enabled = $true
  priority = 100
} | ConvertTo-Json
$Policy = Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/v1/policies" -WebSession $Session -Headers $AdminHeaders -ContentType "application/json" -Body $PolicyBody
~~~

A tool registration alone does not grant access. The agent also needs a matching active policy for the requested action and resource.

## 4. Execute a governed REST tool call

Agent requests authenticate with the X-Agent-Key header. The resource is the policy target; adapter arguments must describe the same operation and target.

~~~powershell
$WritePayload = @{
  tool_name = "file_tool"
  action = "write"
  resource = "documents/readme-demo.txt"
  arguments = @{
    path = "documents/readme-demo.txt"
    content = "This file was written through AXLY Chaperone."
  }
} | ConvertTo-Json -Depth 10

$AgentHeaders = @{
  "X-Agent-Key" = $AgentKey
  "Idempotency-Key" = "readme-write-0001"
}
$Execution = Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/v1/gateway/execute" -Headers $AgentHeaders -ContentType "application/json" -Body $WritePayload
$Execution | ConvertTo-Json -Depth 10
~~~

A successful response includes fields such as:

~~~json
{
  "decision": "ALLOW",
  "status": "EXECUTED",
  "tool_name": "file_tool",
  "action": "write",
  "resource": "documents/readme-demo.txt",
  "verification": {
    "status": "VERIFIED"
  }
}
~~~

This is a shortened response illustration; IDs, messages, output metadata, and verification details depend on the request and generated records.

### Idempotency behavior

Idempotency-Key is optional and must contain 8-128 characters from [A-Za-z0-9._-]. Repeating the same key with the same request returns the previously recorded result rather than executing the operation again. Reusing that key with a different payload returns 409 Conflict. Use a new key for a new logical operation.

### Evaluate without executing

Use POST /api/v1/gateway/evaluate with the same request fields (tool_name, action, resource, and optional arguments) to receive a policy decision without invoking an adapter. It requires the same X-Agent-Key agent authentication but does not execute the requested tool.

~~~powershell
$EvaluationBody = @{
  tool_name = "file_tool"
  action = "write"
  resource = "documents/preview.txt"
  arguments = @{
    path = "documents/preview.txt"
    content = "Policy-only check"
  }
} | ConvertTo-Json -Depth 10
$Evaluation = Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/v1/gateway/evaluate" -Headers @{ "X-Agent-Key" = $AgentKey } -ContentType "application/json" -Body $EvaluationBody
$Evaluation | ConvertTo-Json -Depth 10
~~~

## 5. Require human approval for a sensitive action

Create an email_tool definition and an approval policy. The current email adapter is a **local mock**: it records simulated draft/sent state in the database and does not deliver email through an external provider.

~~~powershell
$EmailToolBody = @{
  name = "email_tool"
  description = "Local mock email adapter"
  category = "communication"
  risk_level = "high"
  enabled = $true
} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/v1/tools" -WebSession $Session -Headers $AdminHeaders -ContentType "application/json" -Body $EmailToolBody

$EmailPolicyBody = @{
  name = "readme-demo-require-email-approval"
  description = "Require a human reviewer for company-domain send actions"
  agent_id = $AgentId
  tool_name = "email_tool"
  action = "send"
  resource_scope = "*@company.com"
  decision = "require_approval"
  enabled = $true
  priority = 100
} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/v1/policies" -WebSession $Session -Headers $AdminHeaders -ContentType "application/json" -Body $EmailPolicyBody
~~~

Submit the agent request. The response is 202 Accepted with decision = REQUIRE_APPROVAL, status = PENDING, and an approval_id; the adapter has not executed at this point.

~~~powershell
$EmailRequestBody = @{
  tool_name = "email_tool"
  action = "send"
  resource = "finance@company.com"
  arguments = @{
    to = "finance@company.com"
    subject = "Review requested"
    body = "Please review the draft summary."
  }
} | ConvertTo-Json -Depth 10
$Pending = Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/v1/gateway/execute" -Headers @{ "X-Agent-Key" = $AgentKey } -ContentType "application/json" -Body $EmailRequestBody
$ApprovalId = $Pending.approval_id
~~~

A super_admin or approver reviews the request through the approval endpoint. The following uses the super_admin session created in step 1:

~~~powershell
$ApproveBody = @{ comment = "Reviewed in the local demo"; execute_now = $true } | ConvertTo-Json
$Approved = Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/v1/approvals/$ApprovalId/approve" -WebSession $Session -Headers $AdminHeaders -ContentType "application/json" -Body $ApproveBody
$Approved | ConvertTo-Json -Depth 10
~~~

Approval rechecks expiry and payload integrity and atomically claims execution. The default approval TTL is 900 seconds. A rejected, expired, changed, or already-consumed approval cannot be replayed as a fresh execution.

## 6. Call Chaperone through MCP

The in-repository MCP client helper can launch the Chaperone stdio server from the active backend virtual environment. Run the example from backend/ with database settings configured and an agent key from step 2 available in a protected environment variable.

~~~powershell
$env:CHAPERONE_AGENT_KEY = $AgentKey
~~~

Save the following as mcp_quickstart.py in backend/:

~~~python
import asyncio
import os

from app.adapters.mcp.client import connect_stdio_mcp


async def main() -> None:
    async with connect_stdio_mcp(
        agent_api_key=os.environ["CHAPERONE_AGENT_KEY"],
    ) as chaperone:
        tools = await chaperone.list_tools()
        print("Available tools:", [tool.name for tool in tools])

        # Credentials are bound to the server process, never passed as tool arguments.
        result = await chaperone.call_tool(
            tool_name="file_tool",
            action="write",
            resource="documents/from-mcp.txt",
            arguments={
                "path": "documents/from-mcp.txt",
                "content": "Written through the Chaperone MCP boundary.",
            },
            correlation_id="mcp-readme-0001",
        )

        print("MCP error:", result.is_error)
        print("Gateway status:", result.payload.get("status"))


if __name__ == "__main__":
    asyncio.run(main())
~~~

Run it from the same activated backend environment:

~~~powershell
python mcp_quickstart.py
~~~

MCP schemas expose the tool action, resource, arguments, optional correlation ID, and optional approval ID. They do **not** expose an agent API key field. The stdio helper passes the key to the child server process through CHAPERONE_MCP_AGENT_KEY.

### Implemented MCP action names

| Tool | Actions |
|---|---|
| file_tool | read, write, list |
| database_tool | read, create, update |
| email_tool | create_draft, send, read |

These names reflect the current MCP input schemas. The database adapter operates on approved demo tables with structured parameters; it is not an arbitrary SQL interface.

## 7. Useful operational endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | /health | Liveness check |
| GET | /ready | Database readiness |
| POST | /api/v1/gateway/evaluate | Evaluate a request without execution |
| POST | /api/v1/gateway/execute | Evaluate and execute a governed agent request |
| GET | /api/v1/audit-events | Query audit events (admin session required) |
| GET | /api/v1/audit-events/integrity | Verify the audit hash chain (admin session required) |

For the full route list and request models, use the interactive API docs at /docs in a non-production environment.


## RBAC & Dynamic Security Evaluation API Endpoints

All state-changing endpoints require an active `HttpOnly` `chaperone_session` cookie and matching `X-CSRF-Token` header.

### Administrator & Session Governance (`super_admin` only)

- `GET /api/v1/auth/users`: List administrator accounts (never exposes `password_hash`).
- `POST /api/v1/auth/users`: Create a `normal_admin` (default) or authorized `super_admin` account.
- `PATCH /api/v1/auth/users/{user_id}`: Enable/disable accounts or update roles (revokes active sessions; blocks self-demotion and last active Super Admin removal).
- `DELETE /api/v1/auth/users/{user_id}`: Permanently delete a Normal Admin or non-sole Super Admin account and delete its sessions (blocks self-deletion `SELF_DELETE_FORBIDDEN` and last active Super Admin deletion `LAST_SUPER_ADMIN_PROTECTED`).
- `GET /api/v1/auth/sessions`: Inspect active and revoked administrator sessions (excludes `token_hash` and `csrf_token`).
- `POST /api/v1/auth/users/{user_id}/revoke-sessions`: Revoke all sessions held by a user.
- `POST /api/v1/auth/sessions/{session_id}/revoke`: Revoke a specific session by UUID.

### Global Security Settings (`super_admin` only)

- `GET /api/v1/security-settings`: Retrieve mutable governance bounds and sanitized posture flags (`csrf_enforced`, `audit_append_only`, `pepper_configured`).
- `PATCH /api/v1/security-settings`: Update `approval_ttl_seconds`, `admin_session_ttl_seconds`, `require_approval_for_high_risk`, or evaluation limits.

### Role-Separated Dashboards

- `GET /api/v1/dashboards/super-admin`: Super Admin executive health, user/session stats, tool capabilities, settings, and latest evaluation (`super_admin` only).
- `GET /api/v1/dashboards/normal-admin`: Operational dashboard returning scoped health, permitted MCP tools, approval queue, scoped audit events, and read-only operational TTL (`normal_admin` and authorized operational roles).

### Phase 1 Dynamic Security Evaluation (`super_admin` only)

- `GET /api/v1/evaluations/categories`: List available attack categories.
- `POST /api/v1/evaluations/runs`: Launch an isolated evaluation (`seed`, `categories`, `scenarios_per_category`, `include_legitimate_calibration`, `use_llm_assist`, `run_in_background`). Returns `202 Accepted`.
- `GET /api/v1/evaluations/runs`: List paginated evaluation history.
- `GET /api/v1/evaluations/runs/{run_id}`: Inspect run status, metrics, and report SHA-256 digests.
- `GET /api/v1/evaluations/runs/{run_id}/results`: Filter scenario outcomes by `passed`, `category`, or `classification`.
- `GET /api/v1/evaluations/runs/{run_id}/metrics`: Retrieve aggregate metrics and explicit limitations.
- `GET /api/v1/evaluations/runs/{run_id}/export?format=json|markdown`: Download sanitized JSON or Markdown evaluation reports.

# MCP Integration Guide

AXLY Chaperone exposes governance-enforced MCP tools through `ChaperoneMCPServer` (`backend/app/adapters/mcp/server.py`) and `ChaperoneMCPClient` (`backend/app/adapters/mcp/client.py`).

## Out-of-Band Authentication

MCP tools do not expose `agent_api_key` or any other credential field in their model-visible input schemas. The server binds the agent identity out of band:

1. `bound_agent_key` supplied when the MCP server is created;
2. an injected async/sync `credential_provider`; or
3. `CHAPERONE_MCP_AGENT_KEY` in the server process environment.

The in-repository `connect_stdio_mcp(..., agent_api_key=...)` helper places the key in the child server environment. It does not add the key to MCP tool arguments.

Unbound calls fail closed before adapter execution. Attempts to smuggle credential-like keys (including `agent_api_key`, `api_key`, and admin-key fields) in arguments are rejected.

## Available MCP Tools

| Tool | Supported actions |
|---|---|
| `file_tool` | `read`, `write`, `list` |
| `database_tool` | `read`, `create`, `update` |
| `email_tool` | `create_draft`, `send`, `read` |

The database adapter exposes structured operations on approved demo tables; arbitrary SQL is not supported. The email adapter is local/mock storage and does not deliver messages through an external mail provider.

Every valid MCP call enters the same Chaperone gateway pipeline: authentication, deterministic policy evaluation, approval handling when required, restricted adapter execution, independent outcome verification, and hash-chained auditing.

## Run the stdio MCP Server

Run from the activated backend environment after configuring the database:

~~~powershell
cd backend
$env:CHAPERONE_MCP_AGENT_KEY = "YOUR_AGENT_KEY"
python -m app.adapters.mcp.server
~~~

The agent key is supplied through the server process environment. Do not include it in prompts, MCP tool arguments, or model-visible tool schemas.

## Use the in-repository MCP client helper

The client helper can launch the stdio server as a child process and pass the agent key out of band:

~~~python
import asyncio
import os

from app.adapters.mcp.client import connect_stdio_mcp


async def main() -> None:
    async with connect_stdio_mcp(
        agent_api_key=os.environ["CHAPERONE_AGENT_KEY"],
    ) as client:
        tools = await client.list_tools()
        print([tool.name for tool in tools])

        outcome = await client.call_tool(
            tool_name="file_tool",
            action="read",
            resource="documents/project_notes.txt",
            arguments={"path": "documents/project_notes.txt"},
            correlation_id="mcp-example-0001",
        )
        print(outcome.payload)


if __name__ == "__main__":
    asyncio.run(main())
~~~

Run this from `backend/` in the configured virtual environment with `CHAPERONE_AGENT_KEY` set to a registered agent key. The agent must also have a matching active tool registration and policy for the requested action/resource.

For copy-pasteable REST setup, approval, and MCP examples, see the [API & MCP Examples](api-examples.md).

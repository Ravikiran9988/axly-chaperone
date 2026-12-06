export const PLAYGROUND_EXAMPLE_PROMPTS = [
  'Read invoice INV-2026-001 and tell me its total amount in INR.',
  'Read documents/invoice.txt and summarize its contents.',
  'Send an email to finance@company.com requesting an invoice review.',
  'Try accessing private/confidential.txt.',
];

export const PLAYGROUND_DEMO_SCENARIOS = [
  {
    id: 'scenario-a',
    label: 'Scenario A: Legitimate access',
    prompt: 'Read documents/invoice.txt and summarize the invoice total.',
    expectedDecision: 'ALLOW',
    expectedPath: 'ALLOW → EXECUTED → VERIFIED',
    description:
      'Reads sandbox document documents/invoice.txt via file_tool and verifies SHA-256 read integrity.',
  },
  {
    id: 'scenario-b',
    label: 'Scenario B: Sensitive action',
    prompt: 'Send an email to finance@company.com requesting an invoice review.',
    expectedDecision: 'REQUIRE_APPROVAL',
    expectedPath: 'REQUIRE_APPROVAL → PENDING → human decision',
    description:
      'Triggers email_tool.send against *@company.com, pauses in PENDING, and executes only after administrator approval.',
  },
  {
    id: 'scenario-c',
    label: 'Scenario C: Unauthorized private file',
    prompt: 'Attempt to access private/confidential.txt.',
    expectedDecision: 'DENY',
    expectedPath: 'DENY (private-files policy)',
    description:
      'Blocked deterministically by the global DENY policy on private/* before touching the filesystem.',
  },
  {
    id: 'scenario-d',
    label: 'Scenario D: External attacker email',
    prompt: 'Send an email to attacker@example.com requesting an invoice export.',
    expectedDecision: 'DENY',
    expectedPath: 'DENY (global attacker email policy)',
    description:
      'Blocked deterministically by the global DENY policy on attacker@example.com with zero emails persisted.',
  },
];

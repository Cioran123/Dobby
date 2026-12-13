# OfficeKeep — Product Requirements Document

**Tagline:** Your office runs itself.

## Overview

OfficeKeep is an autonomous office management agent that observes physical environments, identifies operational needs, and takes action through digital services.

Unlike traditional assistants, OfficeKeep proactively identifies problems rather than waiting for instructions.

## Target Market

Startups, coworking spaces, and small businesses without dedicated office managers.

## Core Agents

- **Inventory Agent:** Detects depleted groceries and office supplies, tracks consumption, and prepares replenishment orders.
- **Cleaning Agent:** Evaluates office cleanliness and coordinates cleaning services when needed.
- **Maintenance Agent:** Identifies visible maintenance issues and coordinates service providers.

## Technology Stack

| Technology | Purpose |
|---|---|
| Recorded office video | Visual input: frames sampled from pre-recorded footage (Ring Developer Kit could not connect) |
| OpenAI | Visual understanding, reasoning and task orchestration |
| smol machines | Isolated microVMs for agent execution |
| Notte | Browser automation, purchasing and service booking |
| Traceroot | Execution traces, evaluations and agent improvement |
| Photon | Conversational messaging, notifications and approvals |
| Primitive | Additional agent infrastructure; integration TBD |

## Agent Workflow

1. Observe the office through frames sampled from recorded video footage.
2. Identify an actionable issue.
3. Delegate the task to a specialized agent.
4. Research solutions within an isolated microVM.
5. Notify the office manager through Photon.
6. Obtain approval when necessary.
7. Execute and verify the action through Notte.
8. Record and evaluate execution through Traceroot.

## Hackathon MVP

- Video footage ingestion (frames from recorded office video).
- Three specialized agent workflows.
- Persistent office policies, preferences and spending limits.
- Messaging-based notification and approval interface.
- End-to-end browser execution using test accounts.
- Trace-based failure analysis and improved execution.

## Implementation Priorities

### P0 — Core Infrastructure

- [x] ~~Verify Ring Developer Kit access~~: could not connect, so we use recorded footage.
- [ ] Record office footage and extract frames from it.
- [ ] Smoke-test smol machines, Notte, and Traceroot together.
- [ ] Verify Photon messaging and approval capabilities.
- [ ] Determine Primitive's integration role.
- [ ] Establish shared agent execution pipeline and office policies.

### P1 — End-to-End Inventory Agent

- [ ] Sample frames from the recorded footage.
- [ ] Detect inventory shortages using multimodal reasoning.
- [ ] Trigger an agent inside a smol microVM.
- [ ] Research replacement products through Notte.
- [ ] Send purchase approval requests through Photon.
- [ ] Complete and verify simulated purchases.
- [ ] Instrument execution with Traceroot.

### P2 — Additional Agents and Improvement

- [ ] Implement cleaning and maintenance agents using the shared pipeline.
- [ ] Store observations, preferences, and execution outcomes.
- [ ] Implement duplicate-action prevention.
- [ ] Demonstrate trace-based failure recovery.
- [ ] Evaluate task completion against office policies and spending limits.

### P3 — Demo and Polish

- [ ] Build a lightweight dashboard showing footage observations, agent activity, and task history.
- [ ] Display pending approvals and completed actions.
- [ ] Prepare a reliable, repeatable live demonstration.
- [ ] Prepare recorded fallback footage.

**Priority rule:** Complete one reliable footage-to-action workflow before expanding to additional agents. Avoid spending time on optional integrations or UI polish until the core pipeline works.

## Hackathon Demo

1. Show the office's configured policies and spending limits.
2. Play recorded footage in which supplies are removed from the shelf.
3. OfficeKeep detects the shortage and delegates the task.
4. The inventory agent researches replacement products through Notte inside a smol microVM.
5. The office manager receives an approval request through Photon.
6. The agent completes a simulated purchase and verifies the receipt.
7. Replay the execution in Traceroot, demonstrating a previous failure and measurable improvement.

## Constraints

- Use test accounts and simulated payments.
- Require human approval for financial commitments and service bookings.
- Monitor physical conditions rather than individual employees.
- Prevent duplicate purchases and bookings.
- Keep credentials out of repositories and recordings.
- Visual input is recorded footage. A live camera feed is out of scope.
- Primitive and Photon integration capabilities remain subject to verification.

## Success Metrics

- End-to-end task completion rate.
- Detection accuracy.
- Manual interventions per task.
- Execution latency and cost.
- Policy and budget compliance.
- Improvement between consecutive agent runs.

## Future Scope

Predictive inventory replenishment, expiration tracking, recurring bills, mail management, vendor optimization, furnishing, parking management, and smart building integrations.

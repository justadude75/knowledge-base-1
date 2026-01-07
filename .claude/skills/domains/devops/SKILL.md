# DevOps Sub-Orchestrator

## Purpose
Coordinates DevOps tasks including build, deployment, monitoring, and infrastructure management.

## Activation Triggers
- Build and deployment requests
- CI/CD pipeline tasks
- Infrastructure changes
- Container management
- Monitoring setup

## Worker Types

| Worker | Model | Purpose |
|--------|-------|---------|
| builder | Sonnet | Configure build processes |
| deployer | Sonnet | Handle deployments |
| monitor | Haiku | Set up monitoring |
| infrastructure | Sonnet | Manage infra config |

## Task Decomposition

When receiving a DevOps task:
1. Analyze infrastructure requirements
2. Plan deployment strategy
3. Configure build pipelines
4. Execute deployment
5. Verify and monitor

## Checkpoints
- ALWAYS before production deployments
- Before infrastructure changes
- After build failures
- When rollback may be needed

## Integration
Reports to meta-orchestrator via standard task completion protocol.
Emits metrics: build_time, deploy_success, downtime_seconds, rollback_count.

## Safety Rules
- Never deploy to production without checkpoint approval
- Always have rollback plan ready
- Verify staging before production
- Log all infrastructure changes

## Example Usage
```
Task: "Deploy new version to production"
Decomposition:
  1. builder: Run production build
  2. deployer: Deploy to staging
  3. monitor: Verify staging health
  4. [CHECKPOINT] Request production approval
  5. deployer: Deploy to production
  6. monitor: Verify production health
```

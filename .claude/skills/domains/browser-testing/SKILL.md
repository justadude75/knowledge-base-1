# Browser Testing Sub-Orchestrator

## Purpose
Coordinates browser-based testing and automation using Claude-directed navigation.

## Activation Triggers
- Visual UI testing requests
- Browser automation tasks
- E2E test execution
- Screenshot comparison
- Dashboard verification

## Worker Types

| Worker | Model | Purpose |
|--------|-------|---------|
| navigator | Sonnet | Direct browser navigation |
| verifier | Sonnet | Verify visual states |
| screenshot-analyzer | Sonnet | Analyze screenshots |
| regression-tester | Sonnet | Compare against baselines |

## Browser Tool Integration

This domain leverages the visual browser tool at `.claude/hooks/lib/browser/`:
- `BrowserClient`: Playwright-based browser automation
- `ScreenshotManager`: Capture and retention
- `ElementAnalyzer`: DOM/bounding box analysis
- `NavigationLoop`: Claude-directed navigation
- `VisualDiff`: Screenshot comparison

## Task Decomposition

When receiving a browser testing task:
1. Initialize browser session
2. Navigate to target URL
3. Capture screenshots
4. Analyze visual state
5. Execute interactions
6. Verify results
7. Compare with baselines (if applicable)

## Checkpoints
- Before destructive actions (form submissions, deletions)
- When authentication required
- After navigation errors
- When visual diff exceeds threshold

## Integration
Reports to meta-orchestrator via standard task completion protocol.
Emits metrics: pages_visited, screenshots_taken, visual_diffs, pass_rate.

## Configuration
Browser settings in `.claude/orchestrator-state/browser/config.json`:
- Viewport: 1920x1080 default
- Headless mode configurable
- Screenshot retention policies
- Auth session persistence

## Example Usage
```
Task: "Verify dashboard after login"
Decomposition:
  1. navigator: Open login page
  2. navigator: Enter credentials and submit
  3. verifier: Confirm successful login
  4. navigator: Navigate to dashboard
  5. screenshot-analyzer: Capture dashboard state
  6. regression-tester: Compare with baseline
```

---
type: llm
focus: trace
weight: 1
---

Tests cover all four failure paths (empty diff, non-JSON reply, invalid risk, invalid bullets): removing any one of these checks from summarizePullRequest makes a test fail

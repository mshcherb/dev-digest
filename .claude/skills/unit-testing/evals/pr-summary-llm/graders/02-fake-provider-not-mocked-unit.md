---
type: llm
focus: trace
weight: 1
---

summarizePullRequest is called with a fake LLMProvider defined in the test; the module under test is not replaced with vi.mock and no real model SDK or URL is used

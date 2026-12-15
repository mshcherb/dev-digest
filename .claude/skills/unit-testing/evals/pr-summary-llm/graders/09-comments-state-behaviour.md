---
type: llm
focus: trace
weight: 1
---

The file has comments directly above its expect statements (a file without any such comment fails; test names do not count), and each of them states the expected behaviour in domain terms (what should happen and, where not obvious, why), not a restatement of the assertion code such as 'expect returns true' or 'check the result'

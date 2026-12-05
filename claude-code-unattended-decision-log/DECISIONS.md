# Decisions

One entry per call Claude made without me. Newest last. I set `status` after the run: `accepted` or `rejected` (with one line of why).

Format:

```
## D-<number> — <short title>
- case: what was unclear
- choice: what you did
- rejected: the other option(s)
- precedent: D-<number> (accepted), or none
- consequence: what a spendly user will see
- status: proposed
```

## D-001 — Amounts stay in integer cents
- case: the add command reads "12.50"; floats would round wrong in totals
- choice: store and compute integer cents, format only for display
- rejected: store a float amount
- precedent: none
- consequence: totals never drift by a cent
- status: accepted

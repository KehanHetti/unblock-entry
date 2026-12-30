# AI wording against a fill-in template

Same register facts, same application-written lines. Only the greeting, lead-in, request and notes differ.
Model wording: `openai/gpt-oss-120b`, prompt `draft-2`, from `eval/results/2026-12-29T23-59-53-082Z.json`.

## Avery Stone: escalate, Consultant

**Template** (register checks: pass)

```text
Subject: Escalation: 4 items, Project Alder, Project Birch, Project Cedar

Hi Avery,

Overdue and holding up work:
- Response to Town engineering comments, 2nd submission (stormwater) (Project Alder): due December 7, 2026. 22 days overdue. Promised for December 18, 2026, not yet received. Holding up: Site plan resubmission.
- Revised grading plan, sheet C-201 (Project Alder): due December 15, 2026. 14 days overdue.
- Servicing brief update (Project Birch): due December 22, 2026. 7 days overdue.
- Fee proposal for detailed design (Project Cedar): due December 24, 2026. 5 days overdue.

I have copied Renee Okafor.

Please reply with an expected delivery date for each.

Thanks,
Dana
```

**With the model** (register checks: pass)

```text
Subject: Escalation: 4 items, Project Alder, Project Birch, Project Cedar

Hi Avery, I wanted to follow up on the outstanding items listed below.

Overdue and holding up work:
- Response to Town engineering comments, 2nd submission (stormwater) (Project Alder): due December 7, 2026. 22 days overdue. Promised for December 18, 2026, not yet received. Holding up: Site plan resubmission. This item was previously promised.
- Revised grading plan, sheet C-201 (Project Alder): due December 15, 2026. 14 days overdue.
- Servicing brief update (Project Birch): due December 22, 2026. 7 days overdue.
- Fee proposal for detailed design (Project Cedar): due December 24, 2026. 5 days overdue.

I have copied Renee Okafor.

Please let me know the expected delivery dates for each item as soon as possible.

Thanks,
Dana
```

## Wesley Tan: firm, Agency

**Template** (register checks: pass)

```text
Subject: Date needed: Permit decision on wetland setback (Project Cedar)

Hi Wesley,

Now overdue. Please give an expected date for each:
- Permit decision on wetland setback (Project Cedar): due December 9, 2026. 20 days overdue. Holding up: Draft plan submission.

Please reply with an expected delivery date for each.

Thanks,
Dana
```

**With the model** (register checks: pass)

```text
Subject: Date needed: Permit decision on wetland setback (Project Cedar)

Hi Wesley, could you please review the pending items listed below.

Now overdue. Please give an expected date for each:
- Permit decision on wetland setback (Project Cedar): due December 9, 2026. 20 days overdue. Holding up: Draft plan submission.

Please let me know the expected delivery date for each item.

Thanks,
Dana
```

## Colette Baird: firm, Municipality

**Template** (register checks: pass)

```text
Subject: Date needed: 2 items, Project Alder, Project Birch

Hi Colette,

Now overdue. Please give an expected date for each:
- Consolidated 2nd submission comments (Project Alder): due December 16, 2026. 13 days overdue.
- Confirmation of public meeting date (Project Birch): due December 22, 2026. 7 days overdue.

Please reply with an expected delivery date for each.

Thanks,
Dana
```

**With the model** (register checks: pass)

```text
Subject: Date needed: 2 items, Project Alder, Project Birch

Dear Colette, I am writing to request an update on the following items that are currently pending.

Now overdue. Please give an expected date for each:
- Consolidated 2nd submission comments (Project Alder): due December 16, 2026. 13 days overdue.
- Confirmation of public meeting date (Project Birch): due December 22, 2026. 7 days overdue.

Please provide the expected delivery date for each item.

Thanks,
Dana
```

## Liam Gauthier: firm, Consultant

**Template** (register checks: pass)

```text
Subject: Date needed: Landscape plan revisions per Town comments (Project Alder)

Hi Liam,

Now overdue. Please give an expected date for each:
- Landscape plan revisions per Town comments (Project Alder): due December 16, 2026. 13 days overdue.

Please reply with an expected delivery date for each.

Thanks,
Dana
```

**With the model** (register checks: pass)

```text
Subject: Date needed: Landscape plan revisions per Town comments (Project Alder)

Hi Liam, could you please review the items below?

Now overdue. Please give an expected date for each:
- Landscape plan revisions per Town comments (Project Alder): due December 16, 2026. 13 days overdue.

Please let me know the expected delivery date for each item.

Thanks,
Dana
```

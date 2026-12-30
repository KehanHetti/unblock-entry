# AI wording against a fill-in template

Same register facts, same application-written lines. Only the lead-in, request and notes differ.
**Recorded model wording, recomposed by the current application code. Not a fresh generation.**
Model wording: `openai/gpt-oss-120b`, prompt `draft-4`, from `eval/results/2026-12-30T04-19-36-711Z.json`.

## Bianca Rossi: friendly, Agency

**Template** (register checks: pass)

```text
Subject: Quick follow-up: Offer to connect (Project Alder)

Dear Bianca,

Still to come:
- Offer to connect (Project Alder): due December 19, 2026.

Could you send these over when you can?

Thanks,
Reid
```

**With the model** (register checks: pass)

```text
Subject: Quick follow-up: Offer to connect (Project Alder)

Dear Bianca,

Your work is essential for the construction start.

Still to come:
- Offer to connect (Project Alder): due December 19, 2026.

Could you let us know when you expect to have this ready?

Thanks,
Reid
```

## Colette Baird: firm, Municipality

**Template** (register checks: pass)

```text
Subject: Date needed: 2 items, Project Alder, Project Birch

Dear Colette,

Now overdue:
- Consolidated 2nd submission comments (Project Alder): due December 16, 2026. 13 days overdue.
- Confirmation of public meeting date (Project Birch): due December 22, 2026. 7 days overdue.

Please reply with an expected delivery date for each.

Thanks,
Dana
```

**With the model** (register checks: pass)

```text
Subject: Date needed: 2 items, Project Alder, Project Birch

Dear Colette,

Your comments are required for the site plan resubmission.

Now overdue:
- Consolidated 2nd submission comments (Project Alder): due December 16, 2026. 13 days overdue.
- Confirmation of public meeting date (Project Birch): due December 22, 2026. 7 days overdue.

Please reply with the dates you can commit to for each item.

Thanks,
Dana
```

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

Hi Avery,

The outstanding items are holding up the site plan resubmission, draft plan conditions, and the consultant award.

Overdue and holding up work:
- Response to Town engineering comments, 2nd submission (stormwater) (Project Alder): due December 7, 2026. 22 days overdue. Promised for December 18, 2026, not yet received. Holding up: Site plan resubmission.
- Revised grading plan, sheet C-201 (Project Alder): due December 15, 2026. 14 days overdue.
- Servicing brief update (Project Birch): due December 22, 2026. 7 days overdue.
- Fee proposal for detailed design (Project Cedar): due December 24, 2026. 5 days overdue.

I have copied Renee Okafor.

Please let us know what you need to complete these items and when you can commit to delivering them.

Thanks,
Dana
```

## Omar Haddad: firm, Consultant

**Template** (register checks: pass)

```text
Subject: Date needed: 2 items, Project Birch, Project Cedar

Hi Omar,

Now overdue:
- Traffic impact study, final (Project Birch): due December 1, 2026. 28 days overdue. Holding up: Zoning amendment submission.
- Response to Town transportation comments (Project Cedar): due December 23, 2026. 6 days overdue.

Please reply with an expected delivery date for each.

Thanks,
Dana
```

**With the model** (register checks: pass)

```text
Subject: Date needed: 2 items, Project Birch, Project Cedar

Hi Omar,

The traffic impact study for Project Birch is past due and is needed for the Zoning amendment submission.

Now overdue:
- Traffic impact study, final (Project Birch): due December 1, 2026. 28 days overdue. Holding up: Zoning amendment submission.
- Response to Town transportation comments (Project Cedar): due December 23, 2026. 6 days overdue.

Please provide a completion date for each outstanding item.

Thanks,
Dana
```

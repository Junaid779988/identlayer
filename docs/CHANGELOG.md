# Changelog

## M0. Map (8 December 2026)

Delivered:

- `docs/REGULATORY_MAP.md`: 645 requirements from five sources, each with source, section, page, a quote checked word for word against the source, and the table or function that will implement it. Part A sets each line of the brief's research against what the sources say.
- `docs/regulatory/requirements.json`: the same rows as data.
- `docs/OPEN_QUESTIONS.md`: 25 questions, each with what it blocks and what the build does meanwhile.
- `docs/SCHEMA_PROPOSAL.md`: the data model, changed where the sources require.
- `packages/ui/tokens.css`: every colour, type, space and radius token from section 6 of the brief.
- `scripts/check-regulatory-map.mjs`: fails if any requirement lacks a source.
- `scripts/check-contrast.mjs`: fails on any text or icon pair below WCAG 2.2 AA.

Checks: both scripts pass (645 of 645 requirements sourced; 66 of 66 colour pairs).

Not accepted yet:

- MoE Circular 05/2022 could not be read (the link returns 404), so the REAR deadline, document list and filing platform have no source.
- The partial-match deadline of five business days has no source in the documents read.
- The existing code was not in the repository, so the schema proposal is not reconciled with the existing migrations, and there are no tanker tests to run.
- No screenshots: M0 has no screens.

Corrections to the brief found while reading:

- The principal law is now Federal Decree-Law No. 10 of 2025 with Cabinet Resolution No. 134 of 2025.
- The third REAR trigger is funds converted from **or to** a virtual asset.
- Source of funds must be verified in every property transaction, not only recorded.
- Retention is five years from the latest of five events, not from one fixed start point.
- The guidance rates the sector's inherent risk as High. It does not say "2024", "mainland" or "residual".
- Three 500 shades were darkened to reach 3:1 contrast: lagoon, saffron and hold.

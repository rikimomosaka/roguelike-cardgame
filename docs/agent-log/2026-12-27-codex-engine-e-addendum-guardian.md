# Addendum (2026-12-27, guardian design memo)

Read `docs/agent-log/karmic-summoner-guardian-order-design-20261223.md` in this tree
(original master design memo, 2026-12-23). Apply ONLY its Guardian section:

- A Guardian may select or release the ally it guards (target must be a non-Guardian
  ally) during its own turn.
- When the guarded ally takes attack damage, the Guardian takes it instead:
  block first, remaining damage to the Guardian's HP.
- Undecided in the memo and in today's order: when multiple Guardians guard the
  same ally, who takes it (split? priority?). If you decide provisionally, you MUST
  list that provisional decision in the final report's master-confirmation items
  （マスター実画面確認項目 / 確認項目）, explicitly as an undecided point.

The memo's second half (character party order rearrangement by host before run /
on map) is OUT OF SCOPE for this batch. Do not implement it; leave it unstarted.

If your guardian contract / implementation already differs from the above
(e.g. selection timing, guarding another Guardian), update the contract file
`tmp/cti/docs/agent-log/guardian-contract-20261227.md` and the implementation
to match, and note the change in the final report.

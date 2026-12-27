# Codex instruction: engine batch 2026-12-27e (master order 14:32 JST)

You are Codex (engine assignee). Implement ALL items below. Do not stop at a plan.
Report progress in `tmp/engine-20261227e/docs/agent-log/2026-12-27-codex-engine-e-progress.md`
(update it as you go: current item, done items, blockers). Final report:
`tmp/engine-20261227e/docs/agent-log/2026-12-27-codex-engine-e-result.md`.

## Workspace / conflict rules (strict)
- Project root: `C:\Users\Metaverse\projects\roguelike-cardgame`
- Your work tree: `tmp/engine-20261227e` (snapshot of `tmp/cti`). Work ONLY there,
  with ONE exception: early in the task, write the guardian contract file
  `tmp/cti/docs/agent-log/guardian-contract-20261227.md` (that single file only;
  Claude is building display in a separate tree and reads it). Write the contract
  FIRST, before deep implementation, once you have decided the API/DTO shape.
- Do NOT write anything else into `tmp/cti`. Do not overwrite/discard its
  uncommitted changes. No git commit / stage / push anywhere.
- Do not stop dev servers on 5114 / 5173 / 4173. Do not re-publish the share build.
- Never crop source character assets. No background reuse. New icon art must be new.
- At the end produce, inside your tree `docs/agent-log/`:
  - `2026-12-27-codex-engine-e.patch` : unified diff of text changes vs the snapshot
    baseline (the snapshot includes .git; baseline = working tree state at snapshot
    time, which already has many uncommitted changes vs HEAD. So do NOT diff vs HEAD.
    Instead: at task start, record `git status --porcelain` and hashes/mtimes of files
    you will touch, or copy originals of files you modify into
    `docs/agent-log/engine-e-baseline/` mirroring paths, then diff against those.
    Simpler robust method: before modifying any file, copy it to the baseline mirror;
    for new files note them as new. Generate the patch from baseline vs final.)
  - `2026-12-27-codex-engine-e-files.md` : list of new/modified/deleted files,
    explicitly listing binary files (icons etc.) with sizes and SHA-256.
- Run relevant tests; report exact commands and pass/fail counts. Add regression
  tests for item 3 and for the new traits/skills where feasible.
- All player-facing texts must be auto-generated from effect data (auto-translation),
  not hard-coded strings, wherever the existing architecture allows. Where a text
  cannot be auto-generated, say so in the report with the reason.

## Master order (original Japanese, engine-relevant parts verbatim in substance)

1. Share/public build (friend playtest): players must NOT be able to go to layer 2
   or beyond (layer 2 not yet made). Next-layer choice must be unavailable; only
   "return/retreat" (帰還) can be chosen. Enforce also on the server side (reject
   next-layer requests in share build). Dev build unchanged. Do not re-publish.
2. Share build: AUTO button must NOT be displayed for accounts other than test
   (hide entirely, not merely disable). Test判定 = same as existing 「曲を聴く」:
   account ID `test`, case-insensitive. Dev build: display as before.
   (Display is Claude's side too, but engine must provide the flag/判定 so the
   button is not rendered; if the flag already exists, verify and wire it.)
3. Bug: in events with a battle choice (e.g. bandit encounter 盗賊と遭遇), with a
   multi-character party, after victory the pre-battle event dialogue replays
   before the reward screen. Correct flow for EVERY player screen, solo multi-party
   AND multiplayer: pre-battle event dialogue -> battle -> reward screen -> end.
   Fix root cause; write a reproduction/regression test.
4. Bug: relic 「運命の銀貨」 icon is identical to 「ギャンブルダイス」. Create a new
   silver-coin-like icon (no reuse of existing assets) and wire it.
5. バルド (Baldo, Guardian) changes:
   - Trait: 「ターン終了時、再生X(Xは自身のブロック×0.1)を付与し、自身のブロックを0にする。
     敵のアタックでHPにダメージを受けた時、自身に攻勢1を付与。」
     (At turn end: gain Regen X where X = own block x 0.1, then own block becomes 0.
      When taking HP damage from an enemy attack: gain 攻勢1.)
     Rounding of X: follow existing conventions; state the rule in the report.
     Note interaction: block becomes 0 at turn end — check ordering vs existing
     block-decay rules and state what you chose.
   - 戦技 (skill): gauge 1. Usable once per turn, shown as (0/1):
     「自身に再生1を付与。自身のブロックが1以上なら、1枚引く。自身のブロックを0にする。」
   - 奥義 (ultimate) 「不屈の連撃」: gauge 9. 「敵単体に1アタック×X(Xは自身の攻勢の数)。」
     (X hits of 1-attack on a single enemy, X = own 攻勢 count. Define X=0 behavior
      sensibly, e.g. 0 hits, and state it.)
6. テオ (Theo, Tactician) changes:
   - Trait: the existing "draw 1" becomes first-time-per-turn only, plus gain 連環1.
     This is an automatic trigger, NOT a voluntary once-per-turn skill; wording must
     be distinct from 「ターン中1度だけ使用可能」. Target auto-generated text:
     「このターン初めて、自身のワイルドかスーパーワイルドの効果が発動した時、自身に連環1を付与。1枚引く。」
   - Tactician class trait (all classes use this format):
     「このターン初めて、自身が戦技・奥義を使用した時、タクティシャン以外の味方全体に洞察1を付与。」
   - 戦技: 「ターン中1度だけ使用可能(0/1)。自分の山札の1番上のカードにワイルドを刻印する。1枚引く。」
     Engraving Wild is allowed even if the card already has Wild or Super Wild.
     Game rule: multiple Wilds still process only one; Wild+SuperWild -> Super Wild
     takes priority (the Wild side is effectively nullified if already used etc.).
     Implement engraving + priority accordingly and test it.
   - 奥義「大車輪」 gauge cost -> 8.
7. Class traits:
   - Striker: 「このターン初めて、自身がアタックで敵のHPにダメージを与えた時、ストライカー以外の味方全体にゲージ+1。」
   - Enhancer: 「この戦闘中初めて、召喚ユニットとエンハンサー以外の味方がダウンした時、HP1で復活させる。」
     (First time per battle. If multiple Enhancers are present, define and document
      the handling, e.g. only one revival total per battle vs per Enhancer; pick the
      interpretation most consistent with the wording 「この戦闘中初めて」 and state it.)
   - Guardian: 「ガーディアン以外の選択中の味方がアタックによってHPにダメージを受ける時、
     代わりに自身がそのダメージを受ける(自身のブロックがある場合はブロックを消費して防ぐ)。」
     This is a "currently selected ally" system: the Guardian's operator selects ONE
     ally as the guard target (like target selection); when that ally would take HP
     damage from an attack, the Guardian takes it instead (own block can absorb).
     Implement in engine if not present: selection action/API, state, DTO, and
     real-time sync to ALL players (every screen must show who is guarded by which
     Guardian; display/icon rendering is Claude's side, but engine must expose
     guardian id + target id + enough info for the icon overlay).
     Decide edge cases and document: target change timing (any time? own turn only?),
     multiple Guardians guarding same ally, Guardian downed, target downed,
     guarding another Guardian, solo play, AUTO play behavior, summoned units as
     target, non-attack damage (not guarded, per wording アタックによって).
     **Write these decisions into the guardian contract file FIRST** (see above):
     DTO field names, selection API/action name and payload, sync method
     (SignalR event / state diff), and what the display needs.
8. Texts: auto-generated from effect data as much as possible (see above).
9. Stats for all 12 characters (HP / attack / defence / energy / draw):
   - HP order: Guardian > Striker > Tactician > Enhancer. Among Guardians, バルド highest.
   - Attack order: Striker > Tactician > Guardian > Enhancer. カイン highest overall.
   - Defence order: Guardian > Enhancer > Tactician > Striker. ミレイユ highest overall;
     バルド lowest among Guardians.
   - Energy/draw baseline 3 / 5 for everyone; Tactician draw 6; Enhancer energy 4.
   - Overall: Guardian & Striker higher total stats; Tactician & Enhancer lower stats
     but advantaged in energy/draw. Class differences may be quite blatant （露骨）.
   - Baseline is セラ (Sera); セラ defence = 3.
   - "Order" means every member of the higher class exceeds every member of the lower
     class for that stat (strict class separation), unless existing design makes that
     impossible — if so, explain. Keep within-class variation characterful.
   - The final report MUST include a full 12-character stat table
     (name, class, HP, attack, defence, energy, draw) and old->new where changed.
   - Check knock-on effects: tests or balance sims that hard-code stats; update tests
     that encode old values, and note any balance concerns in the report.

## Also
- Identify the 12 characters and their classes from the codebase; do not guess names.
- If share-build detection or test-account判定 already exists, reuse it; cite file paths.
- Keep changes minimal outside the listed scope. Do not refactor unrelated code.
- If something is genuinely ambiguous, choose the most defensible interpretation,
  implement it, and list it under 暫定判断 (provisional decisions) in the report.
  Do not stop and wait for answers.
- Final report must contain: per-item summary with file paths, stat table,
  test commands + results, patch/file-list locations, provisional decisions,
  and a list of items the master should check on the real screen
  （マスター実画面確認項目）.

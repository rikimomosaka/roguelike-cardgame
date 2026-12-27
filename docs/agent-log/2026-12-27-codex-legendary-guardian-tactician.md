# Codex instruction: Legendary card ambient scenes for Guardian + Tactician (2026-12-27)

## Master request (verbatim, 2026-12-27 19:22)
「ストライカーのレジェンダリーはいい感じの加工がおこなわれているが、それ以外ノレジェンダリーのイラストは加工がないか弱い。レジェンダリーにふさわしい動きを感じる加工をお願いします」
(Striker legendaries have good animated treatment; other legendaries have none or weak treatment. Add treatment with a sense of movement worthy of legendary rarity.)

## Your scope (only this)
Add dedicated, art-matched ambient scene definitions in
`src/Client/src/components/ambient/legendaryCardScenes.ts`
(AmbientScene: rays / glows / particles, art coordinates 112x157 dot space)
for ALL dedicated legendary cards of these six characters:
- Guardian: ミレイユ, シルヴィ, バルド
- Tactician: ユノ, テオ, アルル

Expected 3 cards each (18 total), but do NOT assume: enumerate every such card from the real card data in `tmp/cti` (card definitions / catalog / adopted-art data — find the authoritative source, state it in your report) and cover all of them with no omissions. If the real count differs from 18, follow the real data and explain.

Also in scope: the existing class-shared definitions `guardian_legend_bastion` and `tactician_legend_stratagem` may be strengthened if they are clearly weaker than the Striker dedicated scenes.

## Hard boundaries
- Do NOT modify any Striker definition (including `striker_sera_legend_crimson_heaven`, `striker_shion_legend_two_heavens`, `striker_cain_legend_final_guillotine`, `striker_legend_peerless`).
- Do NOT touch Enhancer dedicated cards or `enhancer_legend_hymn` (another agent, Claude, owns Enhancer in parallel; avoid merge conflicts). Leave `universal_legend_golden_dawn` unchanged too.
- Do NOT edit source files in the main tree `tmp/cti`. It is a read-only source. The only files you may write under `tmp/cti` are your result report in `tmp/cti/docs/agent-log/` (named below). Never overwrite or discard existing uncommitted changes anywhere.
- Do not change card design or character design. Do not crop source art.
- No push, no commit, no staging. Do not stop/restart/update servers on ports 5114 / 5173 / 4173.
- Do not read or reference any persona files.

## Working tree and patch
- Work in a separate tree `tmp/legend-gt-20261227` (relative to project root `C:\Users\Metaverse\projects\roguelike-cardgame`, your cwd). If it already exists with prior work, do not delete it; use a suffixed name and report it.
- Copy from `tmp/cti` only what you need: the ambient component files, card data, target + Striker-reference card art, and Client config needed for typecheck/tests. Do not copy multi-GB trees (exclude node_modules, dist, .artifacts, tmp, test-results, .vite). Keep a pristine baseline copy of `legendaryCardScenes.ts` in the work tree (e.g. `_baseline/`).
- Ideally the only source file changed is `legendaryCardScenes.ts`. Change a test file only if an existing test truly requires it, and justify it in the report.
- Deliver `tmp/legend-gt-20261227/legendary-guardian-tactician.patch`: a git-style diff whose paths are `a/src/Client/src/components/ambient/legendaryCardScenes.ts` / `b/...` (relative to the `tmp/cti` root) so it can be applied inside `tmp/cti` later. Generate it against the pristine baseline (e.g. `git diff --no-index`, then normalize paths).
- Verify the patch: `git apply --check` against a scratch copy of the baseline laid out at the same relative path, and also `git apply --check` inside `tmp/cti` (check only — do NOT apply). Report both results. If the `tmp/cti` copy changed meanwhile (parallel work), say so.

## Design requirements
- First read `legendaryCardScenes.ts` in full plus `AmbientScene.tsx` / `AmbientScene.css` so you understand coordinate space, animation semantics, periods, delays, blending, and how class defaults are selected.
- Actually LOOK at each target card's art (open/view the image files; enlarge if needed). Design per picture: follow its light sources and implied motion (flame, water, wind, musical notes, bubbles, sparks, petals, etc. — whatever is actually in that art). Do not paste one generic template onto all cards; each scene must visibly belong to its picture.
- Density benchmark = the Striker dedicated scenes: roughly glow 3-5, particle systems 2-3, rays where they fit the art, with staggered period/delay so motion feels layered. Clearly stronger/more alive than the current class default.
- Do not obscure the face or the main subject: keep strong glows/particles off the face; check your coordinates against the face position in each art.
- Keep the existing code style and type shape exactly. No duplicate keys. Every enumerated target card ID must end up with a dedicated entry — verify this with a script and show the check result.

## Comparison sheets (for phone review)
- Produce, inside `tmp/legend-gt-20261227/`:
  - Animated GIF(s) showing the new treatment actually moving (still images cannot convey motion). Split Guardian / Tactician if needed for readability (max 2 GIFs). Each cell labeled with number + card name (ID in small text). Include one Striker legendary cell labeled as reference （参考） for density comparison. Do not speed up the animation; duration should cover the longest period. Keep file size sane.
  - One PNG contact sheet (labeled the same way), ideally before (class default) vs after at a representative frame. Split into 2 PNGs only if one would be unreadable on a phone.
- Render faithfully: prefer rendering the real AmbientScene component/CSS (headless browser frames) if feasible in the sandbox; otherwise replicate the CSS keyframes/timing/opacity/blending in a generation script as closely as possible and state the method honestly in the report. The sheet must not exaggerate the effect beyond what the real CSS does.
- Never crop the source art in the sheets (full card art area as the game shows it).

## Tests / verification
- Run the relevant checks for the changed area: TypeScript typecheck and the related Vitest tests (e.g. AmbientScene / Card / rarity tests) in the work tree if feasible. You may junction/symlink `node_modules` from `tmp/cti/src/Client` read-only, or invoke its binaries, if the sandbox allows.
- If the Codex sandbox cannot start Node/dotnet tests, say so explicitly in the report and do static verification instead: TS syntax parse, duplicate-key check, every target ID present, coordinates within 112x157, Striker/Enhancer/universal entries byte-identical to baseline.

## Progress + report
- Maintain `tmp/legend-gt-20261227/progress.md`, updating it at each milestone (enumeration done, designs done, sheets done, tests done) so the leader can monitor.
- Final report: `tmp/cti/docs/agent-log/2026-12-27-codex-legendary-guardian-tactician-result.md` (UTF-8), containing:
  1. Full target card list: ID, card name, character, class; enumeration source/method.
  2. Per-card summary of the treatment you designed and how it matches the art.
  3. What you changed (if anything) in `guardian_legend_bastion` / `tactician_legend_stratagem`, and why.
  4. Patch path + apply-check results; comparison sheet paths + rendering method.
  5. Test/verification results (or sandbox limitation, explicitly).
  6. Provisional judgments you made, and confirmation that Striker/Enhancer/universal definitions and `tmp/cti` sources are untouched.
- When fully done, also write `tmp/legend-gt-20261227/done.txt` with a one-line summary.

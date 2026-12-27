# かばう 表示連携契約 2026-12-27f（e 版を置換）

- 通常の setBattleTarget(accountId, { side: 'Ally', slotIndex, ...context('set-target') }) のみ。POST /api/v1/runs/current/battle/set-target の slotIndex は allies の配列添字。participantId と actorInstanceId は操作中の本人。従来の commandId、expectedRevision を使用。専用選択・解除ボタン、guardTargetInstanceId と clearGuardTarget の送信は廃止。敵選択は独立。
- BattleStateDto.participants[] ごとに actorInstanceId がかばう本人、characterId が顔絵の識別子、guardTargetInstanceId?: string | null が対象（出力専用）。双方を allies[].instanceId で引き、対象の slotIndex は配置用。各自の targetAllyIndex が選択状態。ソロの操作交代でも他の席を上書きしない。
- PlayerInput 中の味方選択に即追従し、READY で固定（解除して入力に戻れば再選択可）。敵アタック終了まで保持。次の PlayerInput は残っている有効な選択から再判定。本人・別ガーディアン・未選択・無効・ダウン・戦闘終了は null または省略。生存中の召喚可。AUTO/CPU は有効な選択を維持し、なければ READY 時に前列優先。
- 応答とジャーナルの stateAfter、BattleChanged(lastSequence) → replay、再接続時の戦闘状態から全員に同期。
- 表示は**対象の頭上中央の真上**に、かばう本人の顔と盾を**両方とも半透明**で重ねる。スマホでも対象の描画位置を基準にし、右にずらさない。複数人分を表示。エンジン側に位置補正・不透明度の値はなく、変更なし。

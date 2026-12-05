using System.Text.Json.Nodes;
using RoguelikeCardGame.Core.Cards;
using Xunit;

namespace RoguelikeCardGame.Core.Tests.Cards;

/// <summary>
/// 古いセーブに残ったカード ID の読み替え。クラスごとの「攻撃の基本」「防御の基本」は、
/// 2026-12-05 にユニバーサルの 2 枚へまとめた。
/// </summary>
public class RetiredCardsTests
{
    [Fact]
    public void Old_class_basic_ids_are_renamed_everywhere_in_a_save()
    {
        var run = JsonNode.Parse("""
            {
              "characterId": "guardian_mireille",
              "deck": [
                { "id": "guardian_basic_attack", "upgraded": true },
                { "id": "guardian_basic_defense", "upgraded": false },
                { "id": "guardian_basic_foothold", "upgraded": false }
              ],
              "seenCardBaseIds": ["striker_basic_attack", "universal_common_jab"],
              "activeBattle": {
                "state": {
                  "hand": [{ "instanceId": "c1", "cardDefinitionId": "tactician_basic_defense" }],
                  "drawPile": [{ "instanceId": "c2", "cardDefinitionId": "enhancer_basic_attack" }]
                }
              },
              "activeReward": { "cardChoices": ["striker_basic_defense", "universal_common_jab"] }
            }
            """)!.AsObject();

        Assert.True(RetiredCards.SanitizeRunJson(run));

        var deck = run["deck"]!.AsArray();
        Assert.Equal("universal_basic_attack", deck[0]!["id"]!.GetValue<string>());
        Assert.True(deck[0]!["upgraded"]!.GetValue<bool>());
        Assert.Equal("universal_basic_defense", deck[1]!["id"]!.GetValue<string>());
        Assert.Equal("guardian_basic_foothold", deck[2]!["id"]!.GetValue<string>());
        Assert.Equal("universal_basic_attack", run["seenCardBaseIds"]![0]!.GetValue<string>());
        Assert.Equal("universal_basic_defense",
            run["activeBattle"]!["state"]!["hand"]![0]!["cardDefinitionId"]!.GetValue<string>());
        Assert.Equal("universal_basic_attack",
            run["activeBattle"]!["state"]!["drawPile"]![0]!["cardDefinitionId"]!.GetValue<string>());
        Assert.Equal("universal_basic_defense", run["activeReward"]!["cardChoices"]![0]!.GetValue<string>());
    }

    [Fact]
    public void Strike_and_defend_become_the_universal_basics()
    {
        var run = JsonNode.Parse("""
            { "characterId": "default", "deck": [{ "id": "strike" }, { "id": "defend" }] }
            """)!.AsObject();

        Assert.True(RetiredCards.SanitizeRunJson(run));

        Assert.Equal("universal_basic_attack", run["deck"]![0]!["id"]!.GetValue<string>());
        Assert.Equal("universal_basic_defense", run["deck"]![1]!["id"]!.GetValue<string>());
    }

    [Fact]
    public void A_current_save_is_left_untouched()
    {
        var run = JsonNode.Parse("""
            { "characterId": "default", "deck": [{ "id": "universal_basic_attack" }] }
            """)!.AsObject();

        Assert.False(RetiredCards.SanitizeRunJson(run));
    }
}

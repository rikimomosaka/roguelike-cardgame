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
    public void Old_summon_only_yellow_is_replaced_without_changing_the_summon_card_id()
    {
        var run = JsonNode.Parse("""
            {"deck":[{"id":"summon.kyoshoku_c03.r1.c1.hf"}],
             "activeBattle":{"hand":[{"cardDefinitionId":"enemy_kyoshoku_c03_yellow_ally"}]}}
            """)!.AsObject();
        Assert.True(RetiredCards.SanitizeRunJson(run));
        Assert.Equal("enemy_kyoshoku_c03_yellow", run["activeBattle"]!["hand"]![0]!["cardDefinitionId"]!.GetValue<string>());
        Assert.Equal("summon.kyoshoku_c03.r1.c1.hf", run["deck"]![0]!["id"]!.GetValue<string>());
        Assert.False(RetiredCards.SanitizeRunJson(run));
    }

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

    [Theory]
    [InlineData("striker_tsukasa_downbeat", "striker_common_ukemi", "striker_common_falcon_dive")]
    [InlineData("striker_tsukasa_count_in", "striker_common_guard_form", "striker_common_morning_dew")]
    [InlineData("striker_tsukasa_syncope", "striker_rare_riptide", "striker_rare_twin_falls")]
    [InlineData("striker_tsukasa_refrain", "striker_rare_tempering", "striker_rare_returning_wind")]
    [InlineData("striker_tsukasa_starfall", "striker_epic_falling_peak", "striker_epic_hailstorm")]
    [InlineData("striker_tsukasa_ovation", "striker_epic_iron_vow", "striker_epic_war_horn")]
    public void Archived_striker_slots_migrate_to_live_class_cards(string personal, string former, string current)
    {
        var run = JsonNode.Parse($$"""
            {
              "partyMembers": [{ "deck": [{ "id": "{{personal}}", "upgraded": true }] }],
              "activeBattle": { "hand": [{ "cardDefinitionId": "{{former}}" }] },
              "activeReward": { "cardChoices": ["{{personal}}"] },
              "activeMerchant": { "cards": [{ "id": "{{former}}" }] }
            }
            """)!.AsObject();

        Assert.True(RetiredCards.SanitizeRunJson(run));
        var card = run["partyMembers"]![0]!["deck"]![0]!;
        Assert.Equal(current, card["id"]!.GetValue<string>());
        Assert.True(card["upgraded"]!.GetValue<bool>());
        Assert.Equal(current, run["activeBattle"]!["hand"]![0]!["cardDefinitionId"]!.GetValue<string>());
        Assert.Equal(current, run["activeReward"]!["cardChoices"]![0]!.GetValue<string>());
        Assert.Equal(current, run["activeMerchant"]!["cards"]![0]!["id"]!.GetValue<string>());
        Assert.False(RetiredCards.SanitizeRunJson(run));

        var catalog = RoguelikeCardGame.Core.Data.EmbeddedDataLoader.LoadCatalog();
        Assert.DoesNotContain(personal, catalog.Cards.Keys);
        Assert.DoesNotContain(former, catalog.Cards.Keys);
        Assert.StartsWith("SXW", catalog.Cards[current].Code);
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

namespace RoguelikeCardGame.Server.Services.Rooms;

/// <summary>設定 <c>Rooms</c>。ルームで集まる協力プレイを開けるか、待ち時間など。</summary>
public sealed class RoomOptions
{
    public const string SectionName = "Rooms";

    /// <summary>ルームで遊べるか。既定は閉じる（開発サーバーと E2E 用のサーバーだけ開ける）。</summary>
    public bool Enabled { get; set; }

    /// <summary>1 つのルームの席の数（2〜4）。</summary>
    public int MaxMembers { get; set; } = 4;

    /// <summary>待たれている人が、何秒操作しなければ CPU が代わるか。</summary>
    public int IdleSeconds { get; set; } = 90;

    /// <summary>接続が切れてから、切断と見なすまでの秒数（瞬断を数えない）。</summary>
    public int DisconnectGraceSeconds { get; set; } = 10;

    /// <summary>ホストが切れてから、ランを終わらせるまでの秒数。</summary>
    public int HostGraceSeconds { get; set; } = 180;
}

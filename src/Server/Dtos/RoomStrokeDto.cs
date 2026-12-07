namespace RoguelikeCardGame.Server.Dtos;

/// <summary>マップに引いた線 1 本。点は地図の左上からの割合（0〜1）を x, y, x, y… と並べた物。</summary>
public sealed record RoomStrokeDto(string Id, string MemberId, int Act, double Width, double[] Points);

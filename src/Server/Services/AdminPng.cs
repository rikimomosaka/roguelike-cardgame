using System.Buffers.Binary;
using System.IO.Compression;

namespace RoguelikeCardGame.Server.Services;

// ファイル名や外部変換コマンドを受け取らない。ブラウザーで正規化した 8bit RGBA のみ。
internal static class AdminPng
{
    public static void Validate(string url)
    {
        const string prefix = "data:image/png;base64,";
        if (!url.StartsWith(prefix, StringComparison.Ordinal) || url.Length > 6_000_000)
            throw new InvalidDataException("PNG の形式または容量を確認してください。");
        var bytes = Convert.FromBase64String(url[prefix.Length..]);
        var bad = new InvalidDataException("PNG のヘッダー、寸法または圧縮データが不正です。");
        if (!bytes.AsSpan().StartsWith(new byte[] { 137,80,78,71,13,10,26,10 })) throw bad;
        using var packed = new MemoryStream();
        int width = 0, height = 0;
        for (int pos = 8; pos <= bytes.Length - 12;)
        {
            int len = BinaryPrimitives.ReadInt32BigEndian(bytes.AsSpan(pos));
            if (len < 0 || len > bytes.Length - pos - 12) throw bad;
            var chunk = bytes.AsSpan(pos + 4, len + 4);
            uint crc = uint.MaxValue;
            foreach (byte b in chunk)
            {
                crc ^= b;
                for (int i = 0; i < 8; ++i) crc = (crc >> 1) ^ (0xedb88320u & (0u - (crc & 1)));
            }
            if (~crc != BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(pos + len + 8))) throw bad;
            var type = chunk[..4];
            if (pos == 8)
            {
                if (!type.SequenceEqual("IHDR"u8) || len != 13 || !chunk[12..].SequenceEqual(new byte[]{8,6,0,0,0})) throw bad;
                width = BinaryPrimitives.ReadInt32BigEndian(chunk[4..]);
                height = BinaryPrimitives.ReadInt32BigEndian(chunk[8..]);
                if (width is < 1 or > 2048 || height is < 1 or > 2048) throw bad;
            }
            else if (type.SequenceEqual("IDAT"u8)) packed.Write(chunk[4..]);
            else if (type.SequenceEqual("IEND"u8))
            {
                if (len != 0 || pos + 12 != bytes.Length) throw bad;
                packed.Position = 0;
                using var pixels = new ZLibStream(packed, CompressionMode.Decompress);
                byte[] row = new byte[4 * width + 1];
                for (int y = 0; y < height; y++) { pixels.ReadExactly(row); if (row[0] > 4) throw bad; }
                if (pixels.ReadByte() != -1) throw bad;
                return;
            }
            else if (!type.SequenceEqual("sRGB"u8) && !type.SequenceEqual("pHYs"u8) &&
                     !type.SequenceEqual("gAMA"u8) && !type.SequenceEqual("cHRM"u8)) throw bad;
            pos += len + 12;
        }
        throw bad;
    }
}

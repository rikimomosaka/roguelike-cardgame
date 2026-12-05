using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Options;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.FileBacked;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Services;

public class AccountAuthServicesTests : IDisposable
{
    private readonly string _root =
        Path.Combine(Path.GetTempPath(), "rcg-auth-" + Guid.NewGuid().ToString("N"));

    private IOptions<DataStorageOptions> Options() =>
        Microsoft.Extensions.Options.Options.Create(new DataStorageOptions { RootDirectory = _root });

    public void Dispose()
    {
        if (Directory.Exists(_root)) Directory.Delete(_root, recursive: true);
    }

    [Fact]
    public void PasswordHasher_verifies_only_the_original_password()
    {
        var stored = PasswordHasher.Hash("correct-horse");

        Assert.StartsWith("pbkdf2-sha256$", stored);
        Assert.DoesNotContain("correct-horse", stored);
        Assert.True(PasswordHasher.Verify("correct-horse", stored));
        Assert.False(PasswordHasher.Verify("Correct-horse", stored));
        Assert.False(PasswordHasher.Verify("", stored));
        // 同じパスワードでもソルトが違うので、保存される文字列は毎回変わる。
        Assert.NotEqual(stored, PasswordHasher.Hash("correct-horse"));
    }

    [Theory]
    [InlineData("")]
    [InlineData("plain-text")]
    [InlineData("pbkdf2-sha256$abc$AAAA$AAAA")]
    [InlineData("pbkdf2-sha256$1000$not base64$AAAA")]
    [InlineData("other-scheme$1000$AAAA$AAAA")]
    public void PasswordHasher_rejects_malformed_stored_values(string stored)
    {
        Assert.False(PasswordHasher.Verify("anything", stored));
    }

    [Fact]
    public void PasswordHasher_reports_length_problems()
    {
        Assert.NotNull(PasswordHasher.ValidationError(null));
        Assert.NotNull(PasswordHasher.ValidationError("abc"));
        Assert.NotNull(PasswordHasher.ValidationError(new string('a', 65)));
        Assert.Null(PasswordHasher.ValidationError("test"));
        Assert.Null(PasswordHasher.ValidationError(new string('a', 64)));
    }

    [Fact]
    public void Tokens_survive_a_restart_and_change_with_the_password()
    {
        var account = new Account("Alice", DateTimeOffset.UnixEpoch, PasswordHasher.Hash("first-pass"));
        var service = new AccountTokenService(Options());
        var token = service.Issue(account);

        Assert.False(string.IsNullOrEmpty(token));
        Assert.True(service.IsValid(account, token));
        Assert.False(service.IsValid(account, token + "x"));
        Assert.False(service.IsValid(account, null));

        // 秘密鍵はデータフォルダに保存されるので、作り直したサービスでも同じトークンが通る。
        var restarted = new AccountTokenService(Options());
        Assert.True(restarted.IsValid(account, token));

        var changed = account with { PasswordHash = PasswordHasher.Hash("second-pass") };
        Assert.False(restarted.IsValid(changed, token));

        var other = account with { Id = "Bob" };
        Assert.False(restarted.IsValid(other, token));
    }

    [Fact]
    public void Account_without_password_has_no_token()
    {
        var service = new AccountTokenService(Options());
        var account = new Account("legacy", DateTimeOffset.UnixEpoch);

        Assert.Null(service.Issue(account));
        Assert.False(service.IsValid(account, "anything"));
    }

    [Fact]
    public async Task Repository_stores_and_updates_the_password_hash()
    {
        var repo = new FileAccountRepository(Options());
        await repo.CreateAsync("carol", DateTimeOffset.UnixEpoch, CancellationToken.None);
        Assert.Null((await repo.GetAsync("carol", CancellationToken.None))!.PasswordHash);

        var updated = await repo.SetPasswordHashAsync("CAROL", "hash-1", CancellationToken.None);

        Assert.NotNull(updated);
        Assert.Equal("carol", updated!.Id);
        Assert.Equal(DateTimeOffset.UnixEpoch, updated.CreatedAt);
        Assert.Equal("hash-1", (await repo.GetAsync("carol", CancellationToken.None))!.PasswordHash);

        Assert.Null(await repo.SetPasswordHashAsync("nobody", "hash-2", CancellationToken.None));

        await repo.CreateAsync(
            "dave", DateTimeOffset.UnixEpoch, CancellationToken.None, passwordHash: "hash-3");
        Assert.Equal("hash-3", (await repo.GetAsync("dave", CancellationToken.None))!.PasswordHash);
    }

    [Fact]
    public void Throttle_locks_after_repeated_failures_and_clears_on_success()
    {
        var clock = new ManualTime(DateTimeOffset.UnixEpoch);
        var throttle = new LoginThrottle(clock);

        for (var i = 0; i < LoginThrottle.MaxFailures - 1; i++) throttle.RecordFailure("alice");
        Assert.Equal(0, throttle.SecondsUntilAllowed("alice"));

        throttle.RecordFailure("ALICE"); // 大文字小文字は同じアカウントとして数える
        Assert.Equal(LoginThrottle.LockSeconds, throttle.SecondsUntilAllowed("alice"));
        Assert.Equal(0, throttle.SecondsUntilAllowed("bob"));

        clock.Advance(TimeSpan.FromSeconds(LoginThrottle.LockSeconds - 10));
        Assert.Equal(10, throttle.SecondsUntilAllowed("alice"));

        clock.Advance(TimeSpan.FromSeconds(10));
        Assert.Equal(0, throttle.SecondsUntilAllowed("alice"));

        // 待ち時間が明けても、次の 1 回のまちがいでまた止まる。
        throttle.RecordFailure("alice");
        Assert.Equal(LoginThrottle.LockSeconds, throttle.SecondsUntilAllowed("alice"));

        clock.Advance(TimeSpan.FromSeconds(LoginThrottle.LockSeconds));
        throttle.RecordSuccess("alice");
        throttle.RecordFailure("alice");
        Assert.Equal(0, throttle.SecondsUntilAllowed("alice"));
    }

    private sealed class ManualTime(DateTimeOffset start) : TimeProvider
    {
        private DateTimeOffset _now = start;
        public override DateTimeOffset GetUtcNow() => _now;
        public void Advance(TimeSpan by) => _now += by;
    }
}

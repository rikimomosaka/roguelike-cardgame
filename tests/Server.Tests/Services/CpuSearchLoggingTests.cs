using System;
using System.Collections.Generic;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Logging;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Server.Services;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Services;

/// <summary>
/// CPU の探索が貪欲法へ切り替えた知らせが、サーバーのログへ出ること（docs/current-cpu-card-play-policy.md §7）。
/// 本番は探索の不具合を握りつぶして戦闘を続けるので、ログに出ないと気づけない。
/// </summary>
public class CpuSearchLoggingTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly WebApplicationFactory<Program> _factory;

    public CpuSearchLoggingTests(WebApplicationFactory<Program> factory) => _factory = factory;

    private sealed class CapturingLogger : ILogger
    {
        public List<(LogLevel Level, string Message, Exception? Exception)> Entries { get; } = new();

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter)
            => Entries.Add((logLevel, formatter(state, exception), exception));
    }

    [Fact]
    public void A_bug_of_the_search_is_logged_as_a_warning_with_its_exception()
    {
        var logger = new CapturingLogger();
        var boom = new InvalidOperationException("boom");

        CpuSearchLogging.Write(
            logger, new CpuSearchFallback(CpuSearchFallbackReason.SearchError, "hero_1", IsEnemy: false, boom));
        CpuSearchLogging.Write(
            logger, new CpuSearchFallback(CpuSearchFallbackReason.StepRejected, "enemy_2", IsEnemy: true, boom));

        Assert.Equal(2, logger.Entries.Count);
        Assert.All(logger.Entries, entry =>
        {
            Assert.Equal(LogLevel.Warning, entry.Level);
            Assert.Same(boom, entry.Exception);
        });
        Assert.Contains("hero_1", logger.Entries[0].Message);
        Assert.Contains("SearchError", logger.Entries[0].Message);
        Assert.Contains("味方", logger.Entries[0].Message);
        Assert.Contains("enemy_2", logger.Entries[1].Message);
        Assert.Contains("StepRejected", logger.Entries[1].Message);
        Assert.Contains("敵", logger.Entries[1].Message);
    }

    [Fact]
    public void Running_out_of_time_is_logged_as_information_without_an_exception()
    {
        var logger = new CapturingLogger();

        CpuSearchLogging.Write(
            logger, new CpuSearchFallback(CpuSearchFallbackReason.TimeUp, "hero_1", IsEnemy: false, Exception: null));

        var entry = Assert.Single(logger.Entries);
        Assert.Equal(LogLevel.Information, entry.Level);
        Assert.Null(entry.Exception);
        Assert.Contains("hero_1", entry.Message);
        Assert.Contains("時間", entry.Message);
    }

    [Fact]
    public void The_server_listens_for_fallbacks_once_it_has_started()
    {
        // サービスを取り出すと、サーバーの起動の処理（Program.cs）が走る。
        Assert.NotNull(_factory.Services);

        Assert.NotNull(CpuSearchDiagnostics.FallbackSink);
    }
}

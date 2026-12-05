using System;
using System.ComponentModel.DataAnnotations;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Controllers;

[ApiController]
[Route("api/v1/accounts")]
public sealed class AccountsController : ControllerBase
{
    private readonly IAccountRepository _accounts;
    private readonly AccountTokenService _tokens;
    private readonly LoginThrottle _throttle;

    public AccountsController(
        IAccountRepository accounts, AccountTokenService tokens, LoginThrottle throttle)
    {
        _accounts = accounts;
        _tokens = tokens;
        _throttle = throttle;
    }

    /// <summary>パスワードは省略可（省略したアカウントは照合なし。画面からの作成では必ず付ける）。</summary>
    public sealed record CreateAccountRequest([Required] string AccountId, string? Password = null);

    public sealed record LoginRequest([Required] string AccountId, string? Password = null);

    /// <summary>
    /// <see cref="Token"/> は作成・ログインの応答にだけ入る（以後の API 呼び出しに
    /// <c>X-Account-Token</c> ヘッダで付ける）。パスワードのハッシュは返さない。
    /// </summary>
    public sealed record AccountResponse(
        string Id, DateTimeOffset CreatedAt, bool HasPassword, string? Token = null);

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateAccountRequest request, CancellationToken ct)
    {
        if (request is null) return BadRequest(new { error = "body required" });

        try
        {
            AccountIdValidator.Validate(request.AccountId);
        }
        catch (ArgumentException ex)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }

        string? passwordHash = null;
        if (!string.IsNullOrEmpty(request.Password))
        {
            if (PasswordHasher.ValidationError(request.Password) is { } passwordError)
                return Problem(statusCode: StatusCodes.Status400BadRequest, title: passwordError);
            passwordHash = PasswordHasher.Hash(request.Password);
        }

        try
        {
            var now = DateTimeOffset.UtcNow;
            await _accounts.CreateAsync(request.AccountId, now, ct, passwordHash);
            var account = new Account(request.AccountId, now, passwordHash);
            return CreatedAtAction(
                nameof(Get),
                new { id = request.AccountId },
                ToResponse(account, includeToken: true));
        }
        catch (AccountAlreadyExistsException ex)
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, title: ex.Message);
        }
    }

    /// <summary>
    /// パスワードを照合してトークンを返す。パスワード未設定のアカウント（照合を入れる前に作られたもの）は、
    /// ここで入力されたパスワードがそのまま設定される。
    /// </summary>
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest request, CancellationToken ct)
    {
        if (request is null) return BadRequest(new { error = "body required" });

        try
        {
            AccountIdValidator.Validate(request.AccountId);
        }
        catch (ArgumentException ex)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }

        var wait = _throttle.SecondsUntilAllowed(request.AccountId);
        if (wait > 0)
        {
            Response.Headers.RetryAfter = wait.ToString(System.Globalization.CultureInfo.InvariantCulture);
            return Problem(
                statusCode: StatusCodes.Status429TooManyRequests,
                title: $"パスワードを続けてまちがえました。{wait} 秒待ってからやり直してください。");
        }

        var account = await _accounts.GetAsync(request.AccountId, ct);
        if (account is null)
        {
            return Problem(
                statusCode: StatusCodes.Status404NotFound,
                title: $"アカウントが見つかりません: {request.AccountId}");
        }

        if (string.IsNullOrEmpty(account.PasswordHash))
        {
            if (PasswordHasher.ValidationError(request.Password) is { } passwordError)
                return Problem(statusCode: StatusCodes.Status400BadRequest, title: passwordError);

            var updated = await _accounts.SetPasswordHashAsync(
                account.Id, PasswordHasher.Hash(request.Password!), ct);
            if (updated is null)
            {
                return Problem(
                    statusCode: StatusCodes.Status404NotFound,
                    title: $"アカウントが見つかりません: {request.AccountId}");
            }
            return Ok(ToResponse(updated, includeToken: true));
        }

        if (string.IsNullOrEmpty(request.Password)
            || !PasswordHasher.Verify(request.Password, account.PasswordHash))
        {
            _throttle.RecordFailure(account.Id);
            return Problem(
                statusCode: StatusCodes.Status401Unauthorized,
                title: "パスワードが違います。");
        }

        _throttle.RecordSuccess(account.Id);
        return Ok(ToResponse(account, includeToken: true));
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> Get(string id, CancellationToken ct)
    {
        try
        {
            AccountIdValidator.Validate(id);
        }
        catch (ArgumentException ex)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: ex.Message);
        }

        var account = await _accounts.GetAsync(id, ct);
        if (account is null)
            return Problem(statusCode: StatusCodes.Status404NotFound, title: $"アカウントが見つかりません: {id}");

        return Ok(ToResponse(account, includeToken: false));
    }

    private AccountResponse ToResponse(Account account, bool includeToken) =>
        new(
            account.Id,
            account.CreatedAt,
            HasPassword: !string.IsNullOrEmpty(account.PasswordHash),
            Token: includeToken ? _tokens.Issue(account) : null);
}

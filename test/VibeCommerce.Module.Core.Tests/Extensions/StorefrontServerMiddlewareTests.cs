using System.Collections.Generic;
using System.Net;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Module.Core.FrontStoreApi;
using Xunit;

namespace VibeCommerce.Module.Core.Tests.Extensions;

/// <summary>Only a storefront server that knows the key may name the shopper's IP (the rate limits count by it).</summary>
public class StorefrontServerMiddlewareTests
{
    private static async Task<(string Ip, bool Shared)> Send(string configured, string key, string clientIp)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string> { [StorefrontServerMiddleware.KeySetting] = configured }).Build();
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse("10.0.0.1");
        if (key != null)
        {
            context.Request.Headers[StorefrontServerMiddleware.KeyHeader] = key;
        }

        if (clientIp != null)
        {
            context.Request.Headers[StorefrontServerMiddleware.ClientIpHeader] = clientIp;
        }

        await new StorefrontServerMiddleware(_ => Task.CompletedTask, configuration).InvokeAsync(context);
        return (context.Connection.RemoteIpAddress.ToString(), StorefrontServerMiddleware.IsSharedRequest(context));
    }

    [Theory]
    [InlineData("secret", "secret", "203.0.113.7", "203.0.113.7", false)]
    [InlineData("secret", "secret", null, "10.0.0.1", true)]
    [InlineData("secret", "wrong", "203.0.113.7", "10.0.0.1", false)]
    [InlineData("secret", "wrong", null, "10.0.0.1", false)]
    [InlineData("secret", null, "203.0.113.7", "10.0.0.1", false)]
    [InlineData("", "", "203.0.113.7", "10.0.0.1", false)]
    [InlineData(null, "anything", "203.0.113.7", "10.0.0.1", false)]
    public async Task The_client_ip_is_believed_only_with_the_key(string configured, string key, string clientIp, string expectedIp, bool shared)
    {
        Assert.Equal((expectedIp, shared), await Send(configured, key, clientIp));
    }
}

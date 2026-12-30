using System.Linq;
using VibeCommerce.Module.Core.FrontStoreApi;
using Xunit;

namespace VibeCommerce.Module.Core.Tests.Extensions;

public class StorefrontRevalidationServiceTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("  ")]
    public void No_setting_means_no_storefront(string setting)
    {
        Assert.Empty(StorefrontRevalidationService.ReadUrls(setting, out var invalid));
        Assert.Empty(invalid);
    }

    [Theory]
    [InlineData("http://localhost:3000/", "http://localhost:3000/api/revalidate")]
    [InlineData("http://localhost:3000;http://localhost:3001", "http://localhost:3000/api/revalidate http://localhost:3001/api/revalidate")]
    [InlineData("http://a.test, http://b.test/ http://a.test", "http://a.test/api/revalidate http://b.test/api/revalidate")]
    public void Reads_one_or_more_storefronts(string setting, string expected)
    {
        var urls = StorefrontRevalidationService.ReadUrls(setting, out var invalid);
        Assert.Equal(expected.Split(' '), urls.Select(x => x.ToString()));
        Assert.Empty(invalid);
    }

    [Fact]
    public void A_wrong_address_does_not_stop_the_others()
    {
        var urls = StorefrontRevalidationService.ReadUrls("localhost:3000;http://localhost:3001", out var invalid);
        Assert.Equal("http://localhost:3001/api/revalidate", Assert.Single(urls).ToString());
        Assert.Equal("localhost:3000", Assert.Single(invalid));
    }
}

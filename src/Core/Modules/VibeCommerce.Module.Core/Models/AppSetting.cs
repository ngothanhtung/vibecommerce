using System.ComponentModel.DataAnnotations;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Models;

namespace VibeCommerce.Module.Core.Models;

[StorefrontTag(StorefrontChanges.All)]
public class AppSetting : EntityBaseWithTypedId<string>
{
    public AppSetting(string id)
    {
        Id = id;
    }

    [StringLength(450)]
    public string Value { get; set; }

    [StringLength(450)]
    public string Module { get; set; }

    public bool IsVisibleInCommonSettingPage { get; set; }
}

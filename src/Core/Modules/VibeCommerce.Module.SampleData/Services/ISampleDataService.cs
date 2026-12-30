using System.Collections.Generic;
using System.Threading.Tasks;
using VibeCommerce.Module.SampleData.ViewModels;

namespace VibeCommerce.Module.SampleData.Services;

public interface ISampleDataService
{
    IList<string> GetAvailableIndustries();

    /// <summary>
    /// Replaces the store's content with a set, written in the store's default language: Vietnamese, English, Japanese
    /// or Korean (any other language gets the English texts).
    /// </summary>
    Task ResetToSampleData(SampleDataOption model);
}

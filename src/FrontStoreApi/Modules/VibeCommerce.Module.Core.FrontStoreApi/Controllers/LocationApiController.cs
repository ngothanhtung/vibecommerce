using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Http;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.FrontStoreApi.Controllers;

/// <summary>Countries, states/provinces and districts for address forms.</summary>
[Route(Prefix)]
public class LocationApiController(IRepositoryWithTypedId<Country, string> countryRepository, IRepository<StateOrProvince> stateOrProvinceRepository, IRepository<District> districtRepository) : StoreApiControllerBase
{
    private readonly IRepositoryWithTypedId<Country, string> _countryRepository = countryRepository;
    private readonly IRepository<StateOrProvince> _stateOrProvinceRepository = stateOrProvinceRepository;
    private readonly IRepository<District> _districtRepository = districtRepository;

    public class CountryDto
    {
        public string Id { get; set; }

        public string Name { get; set; }

        public bool IsDistrictEnabled { get; set; }

        public bool IsCityEnabled { get; set; }

        public bool IsZipCodeEnabled { get; set; }
    }

    /// <summary>Countries that can be shipped to.</summary>
    [HttpGet("countries")]
    [ProducesResponseType<List<CountryDto>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Countries() =>
        Ok(await _countryRepository.Query()
            .Where(x => x.IsShippingEnabled)
            .OrderBy(x => x.Name)
            .Select(x => new CountryDto { Id = x.Id, Name = x.Name, IsDistrictEnabled = x.IsDistrictEnabled, IsCityEnabled = x.IsCityEnabled, IsZipCodeEnabled = x.IsZipCodeEnabled })
            .ToListAsync());

    /// <summary>States and provinces of a country.</summary>
    [HttpGet("countries/{countryId}/states-provinces")]
    [ProducesResponseType<List<IdName>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> StatesOrProvinces(string countryId) =>
        Ok(await _stateOrProvinceRepository.Query()
            .Where(x => x.CountryId == countryId)
            .OrderBy(x => x.Name)
            .Select(x => new IdName(x.Id, x.Name))
            .ToListAsync());

    /// <summary>Districts (wards in Vietnam) of a state or province.</summary>
    [HttpGet("states-provinces/{stateOrProvinceId}/districts")]
    [ProducesResponseType<List<IdName>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Districts(long stateOrProvinceId) =>
        Ok(await _districtRepository.Query()
            .Where(x => x.StateOrProvinceId == stateOrProvinceId)
            .OrderBy(x => x.Name)
            .Select(x => new IdName(x.Id, x.Name))
            .ToListAsync());
}

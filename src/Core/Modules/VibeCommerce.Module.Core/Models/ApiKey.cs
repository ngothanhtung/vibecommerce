using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using VibeCommerce.Infrastructure.Models;

namespace VibeCommerce.Module.Core.Models;

/// <summary>
/// A key other software uses to call the admin API. It acts for its owner: it can do what both its <see cref="Permissions"/>
/// and the owner's roles allow, and stops working when the owner's account is disabled. Only a hash of the key is kept.
/// </summary>
public class ApiKey : EntityBase
{
    [Required]
    [StringLength(200)]
    public string Name { get; set; }

    /// <summary>First characters of the key, to recognise it in the list.</summary>
    [Required]
    [StringLength(20)]
    public string Start { get; set; }

    /// <summary>SHA-256 of the key (hex). Keys are 256 random bits, so a plain hash is enough.</summary>
    [Required]
    [StringLength(64)]
    public string Hash { get; set; }

    /// <summary>The staff member who made the key.</summary>
    public long UserId { get; set; }

    public User User { get; set; }

    public List<string> Permissions { get; set; } = [];

    /// <summary>Null = never.</summary>
    public DateTimeOffset? ExpiresOn { get; set; }

    public DateTimeOffset CreatedOn { get; set; } = DateTimeOffset.UtcNow;

    public DateTimeOffset? LastUsedOn { get; set; }

    [StringLength(64)]
    public string LastUsedIp { get; set; }
}

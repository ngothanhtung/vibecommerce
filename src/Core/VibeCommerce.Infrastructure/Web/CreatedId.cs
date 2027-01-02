namespace VibeCommerce.Infrastructure.Web;

/// <summary>Body of a "created" answer: the id of the new record.</summary>
public record CreatedId(long Id);

/// <summary>A record to pick from: its id and name.</summary>
public record IdName(long Id, string Name);

using System.Collections.Generic;

namespace VibeCommerce.Module.Catalog.BackOffice.ViewModels;

/// <summary>What importing a product CSV file would do. Nothing is saved by a preview.</summary>
/// <param name="Problem">Why the file cannot be read at all (then there are no rows), or null.</param>
/// <param name="Fingerprint">Sent back with the import: it is refused when the products changed since this preview.</param>
/// <param name="IgnoredColumns">Columns of the file that are not imported (unknown ones).</param>
/// <param name="StockIgnored">The file has stock numbers that differ from the store's: stock only changes through the inventory.</param>
/// <param name="Rows">Rows with errors first, then new and changed products; unchanged rows are only counted. At most 500.</param>
public record ProductImportPreview(
    string Problem,
    string Fingerprint,
    int Total,
    int Creates,
    int Updates,
    int Unchanged,
    int Errors,
    IList<string> IgnoredColumns,
    bool StockIgnored,
    IList<ProductImportRow> Rows);

/// <param name="Line">Line of the file (1 = the header).</param>
/// <param name="Action">create, update, unchanged or error.</param>
public record ProductImportRow(int Line, string Action, long? Id, string Name, string Sku, IList<ProductImportChange> Changes, IList<ProductImportError> Errors);

/// <summary>A cell that changes (null = empty).</summary>
public record ProductImportChange(string Column, string From, string To);

public record ProductImportError(string Column, string Value, string Message);

public record ProductImportResult(int Created, int Updated);

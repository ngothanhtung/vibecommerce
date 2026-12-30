using System;
using System.Linq;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Migrations;
using VibeCommerce.Module.Core.Data;

// Applies pending migrations to the database in ConnectionStrings:DefaultConnection.
// Run this before starting a new version of BackOfficeApi/FrontStoreWeb.
// Then loads the reference data shipped with the code, adding only missing rows: locations (countries,
// US states, Vietnamese provinces and wards), UI strings (key catalogue + bundled translations) and the cash register
// data (walk-in customer, Pos.* settings); the first time
// after the stock ledger arrived, it also starts the reservations of open orders (OrderStockSeed).
using var db = new MigrationVibeDbContextFactory().CreateDbContext(args);
var isNewDatabase = !db.Database.GetAppliedMigrations().Any();
var pending = db.Database.GetPendingMigrations().ToList();
if (pending.Count == 0)
{
    Console.WriteLine("Database is up to date.");
}
else
{
    Console.WriteLine($"Applying {pending.Count} migration(s): {string.Join(", ", pending)}");
    db.Database.Migrate();
}

if (isNewDatabase)
{
    FirstRunSetup.SetDefaultLanguage(db);
    FirstRunSetup.SetDefaultCurrency(db);
    FirstRunSetup.MarkPending(db);
    Console.WriteLine("New database: the admin app opens the setup wizard at the first sign-in.");
}

var locations = VibeCommerce.Module.Core.Data.LocationSeed.Apply(db);
Console.WriteLine(locations > 0 ? $"Added {locations} location row(s) (countries, states/provinces, districts)." : "Locations are up to date.");

var strings = VibeCommerce.Module.Localization.LocalizationSeed.Apply(db);
Console.WriteLine(strings > 0 ? $"Added {strings} UI string(s)." : "UI strings are up to date.");
var pos = VibeCommerce.Module.Pos.Data.PosSeed.Apply(db);
Console.WriteLine(pos > 0 ? $"Added {pos} cash register row(s) (walk-in customer, Pos.* settings)." : "Cash register data is up to date.");

var reservations = VibeCommerce.Module.Orders.Data.OrderStockSeed.Apply(db);
if (reservations > 0)
{
    Console.WriteLine($"Started the order reservations of the stock ledger ({reservations} row(s)).");
}

// The administrator's seeded password is public: replace it with Admin:InitialPassword (Admin__InitialPassword in the env file).
var (admin, adminError) = await DefaultAdmin.ReplacePassword(db, MigrationVibeDbContextFactory.BuildConfiguration()["Admin:InitialPassword"]);
switch (admin)
{
    case DefaultAdmin.Outcome.Replaced:
        Console.WriteLine("The administrator's password is now Admin:InitialPassword. Remove that setting, it is not needed any more.");
        break;
    case DefaultAdmin.Outcome.StillDefault:
        Console.WriteLine("WARNING: the administrator still has the default password, which only works in Development. On a server, set Admin__InitialPassword and run this again.");
        break;
    case DefaultAdmin.Outcome.Rejected:
        Console.Error.WriteLine($"Admin:InitialPassword was not accepted: {adminError}");
        return 1;
}

Console.WriteLine("Done.");
return 0;

using System;
using System.Collections.Generic;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using VibeCommerce.Module.Core.Data;

namespace VibeCommerce.Module.SampleData.Data;

public class SqlRepository(VibeDbContext dbContext, ILogger<SqlRepository> logger) : ISqlRepository
{
    private readonly DbContext _dbContext = dbContext;
    private readonly ILogger _logger = logger;

    public void RunCommand(string command)
    {
        _logger.LogDebug(command);
        _dbContext.Database.ExecuteSqlRaw(command);
    }

    /// <summary>All or nothing: a failing statement rolls back the ones before it, so a reset never leaves the
    /// store half deleted.</summary>
    public void RunCommands(IEnumerable<string> commands)
    {
        using var transaction = _dbContext.Database.BeginTransaction();
        foreach (var command in commands)
        {
            RunCommand(command);
        }

        transaction.Commit();
    }

    /// <summary>The PostgreSQL scripts hold one statement per line.</summary>
    public IEnumerable<string> PostgresCommands(IEnumerable<string> lines)
    {
        var commands = new List<string>();
        foreach (var line in lines)
        {
            if (!string.IsNullOrWhiteSpace(line))
            {
                commands.Add(line);
            }
        }

        return commands;
    }
}

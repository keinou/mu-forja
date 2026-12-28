// <copyright file="CustomDbHelper.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Threading;
using Microsoft.Extensions.Logging;
using Npgsql;

/// <summary>
/// Opens connections to the separate <c>custom</c> schema used by the bestiary, battle pass and VIP features.
/// Database failures are logged and never thrown to the game server.
/// </summary>
internal static class CustomDbHelper
{
    private static int _loggedFailure;

    /// <summary>
    /// Builds the connection string from environment variables, falling back to the local development database.
    /// </summary>
    /// <returns>The Npgsql connection string.</returns>
    internal static string BuildConnectionString()
    {
        var host = Environment.GetEnvironmentVariable("DB_HOST");
        var user = Environment.GetEnvironmentVariable("DB_ADMIN_USER");
        var password = Environment.GetEnvironmentVariable("DB_ADMIN_PW");
        var port = Environment.GetEnvironmentVariable("DB_PORT");
        if (string.IsNullOrWhiteSpace(host))
        {
            host = "localhost";
        }

        if (string.IsNullOrWhiteSpace(user))
        {
            user = "postgres";
        }

        if (string.IsNullOrWhiteSpace(password))
        {
            password = "admin";
        }

        if (string.IsNullOrWhiteSpace(port))
        {
            port = "5432";
        }

        return $"Host={host};Port={port};Database=openmu;Username={user};Password={password};Timeout=5;Command Timeout=8;Pooling=true";
    }

    /// <summary>
    /// Opens a connection, or returns <c>null</c> when the database is unavailable.
    /// </summary>
    /// <param name="logger">The logger.</param>
    /// <returns>An open connection, or <c>null</c>.</returns>
    internal static async Task<NpgsqlConnection?> TryOpenAsync(ILogger logger)
    {
        try
        {
            var connection = new NpgsqlConnection(BuildConnectionString());
            await connection.OpenAsync().ConfigureAwait(false);
            return connection;
        }
        catch (Exception ex)
        {
            if (Interlocked.Exchange(ref _loggedFailure, 1) == 0)
            {
                logger.LogWarning(ex, "Custom feature database is unavailable. Bestiary, battle pass and VIP stay inactive until it recovers.");
            }

            return null;
        }
    }

    /// <summary>
    /// Logs a query failure without throwing.
    /// </summary>
    /// <param name="logger">The logger.</param>
    /// <param name="ex">The exception.</param>
    /// <param name="operation">The operation name.</param>
    internal static void LogFailure(ILogger logger, Exception ex, string operation)
    {
        logger.LogWarning(ex, "Custom feature database operation {Operation} failed.", operation);
    }
}

// <copyright file="WalkablePlacementFallback.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic;

using MUnique.OpenMU.Pathfinding;

/// <summary>
/// MU FORJA: rede de segurança para quando um jogador é colocado num tile bloqueado
/// (login com posição salva bloqueada, warp/gate ou respawn). Em vez de mandar o jogador
/// para a safezone de outro mapa, procura o tile caminhável mais próximo no mesmo mapa.
/// Não altera a validação de movimento (<see cref="PlayerMovement"/> / WalkSpeedCheck).
/// </summary>
internal static class WalkablePlacementFallback
{
    /// <summary>
    /// Raio máximo (em tiles, distância de Chebyshev) da busca em espiral.
    /// </summary>
    private const int MaxRadius = 32;

    /// <summary>
    /// Procura o tile caminhável mais próximo de (<paramref name="x"/>, <paramref name="y"/>),
    /// em anéis crescentes ao redor dele. Dentro do primeiro anel que tenha algum tile
    /// caminhável, escolhe o de menor distância euclidiana.
    /// </summary>
    /// <param name="terrain">O terreno do mapa em que o jogador foi colocado.</param>
    /// <param name="x">Coordenada X original.</param>
    /// <param name="y">Coordenada Y original.</param>
    /// <returns>O tile encontrado, ou <c>null</c> se não houver tile caminhável dentro do raio.</returns>
    public static Point? FindNearestWalkable(GameMapTerrain terrain, int x, int y)
    {
        var walkMap = terrain.WalkMap;
        for (var radius = 1; radius <= MaxRadius; radius++)
        {
            Point? best = null;
            var bestDistance = int.MaxValue;
            for (var dx = -radius; dx <= radius; dx++)
            {
                for (var dy = -radius; dy <= radius; dy++)
                {
                    // Só a borda do anel atual; os anéis internos já foram verificados.
                    if (Math.Max(Math.Abs(dx), Math.Abs(dy)) != radius)
                    {
                        continue;
                    }

                    var nx = x + dx;
                    var ny = y + dy;
                    if (nx < 0 || ny < 0 || nx > 255 || ny > 255 || !walkMap[nx, ny])
                    {
                        continue;
                    }

                    var distance = (dx * dx) + (dy * dy);
                    if (distance < bestDistance)
                    {
                        bestDistance = distance;
                        best = new Point((byte)nx, (byte)ny);
                    }
                }
            }

            if (best is not null)
            {
                return best;
            }
        }

        return terrain.AnyWalkableCoordinate;
    }

    /// <summary>
    /// Se o personagem estiver num tile bloqueado do mapa atual, move-o para o tile
    /// caminhável mais próximo e registra um Warning. Deve ser chamado antes de o jogador
    /// ser adicionado ao mapa, para que ele já entre na posição corrigida.
    /// </summary>
    /// <param name="player">O jogador.</param>
    /// <returns><c>true</c> se a posição foi corrigida.</returns>
    public static bool TryRelocateIfBlocked(Player player)
    {
        if (player.CurrentMap is not { } map || player.SelectedCharacter is not { } character)
        {
            return false;
        }

        var x = character.PositionX;
        var y = character.PositionY;
        if (map.Terrain.WalkMap[x, y])
        {
            return false;
        }

        if (FindNearestWalkable(map.Terrain, x, y) is not { } target)
        {
            player.Logger.LogError(
                "Player {Player} is on blocked tile ({X},{Y}) of map {Map} and no walkable tile was found.",
                player, x, y, map.MapId);
            return false;
        }

        character.PositionX = target.X;
        character.PositionY = target.Y;
        player.Logger.LogWarning(
            "Player {Player} was placed on blocked tile ({X},{Y}) of map {Map}; moved to nearest walkable tile ({NewX},{NewY}).",
            player, x, y, map.MapId, target.X, target.Y);
        return true;
    }
}

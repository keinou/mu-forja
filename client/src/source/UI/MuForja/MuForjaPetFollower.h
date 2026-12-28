#pragma once

namespace MuForja
{
// Client-side miniature monster pet that follows the hero.
// Polls the MU FORJA site for the equipped pet on a background thread.
void UpdatePetFollower();
void RenderPetFollower();
// Ask for an immediate refresh (called after Equipar / Desequipar).
void RequestPetFollowerRefresh();
}

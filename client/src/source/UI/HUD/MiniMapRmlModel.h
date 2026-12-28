#pragma once

#include <RmlUi/Core/Types.h>

#include <vector>

namespace mu::ui::window
{
// A rectangle of the window, physical px: one of the regions the map may paint (see
// CMiniMap::SyncClips()).
struct MiniMapClipEntry
{
    float left = 0.f, top = 0.f, width = 0.f, height = 0.f;
    // -left / -top: .world's offset back to window coordinates (the data expressions have no
    // unary minus).
    float worldLeft = 0.f, worldTop = 0.f;
};

struct MiniMapMarkerEntry
{
    bool portal = false;   // MINI_MAP::Kind 2 (a gate), else an NPC
    float size = 15.f;     // the icon's side, physical px (the original never scaled it)
    Rml::String transform; // CSS matrix() placing the icon element
};

struct MiniMapHotspotEntry
{
    float left = 0.f;
    float top = 0.f;
    bool hovered = false;
    bool activeTarget = false;
};

struct MiniMapRouteDotEntry
{
    float left = 0.f;
    float top = 0.f;
};

struct MiniMapRmlModel
{
    float textPx = 0.f; // native text size in physical px (RmlNativeTextSize.h)

    std::vector<MiniMapClipEntry> clips;

    Rml::String mapSource;    // the world's mini_map texture, relative to the document
    Rml::String mapTransform; // CSS matrix() placing the 800x800 map element
    std::vector<MiniMapMarkerEntry> markers;
    std::vector<MiniMapHotspotEntry> hotspots;
    std::vector<MiniMapRouteDotEntry> routeDots;
    std::vector<Rml::String> sideLines; // CSS matrix() of each left/right border tile
    Rml::String closeHint;

    // Auto-walk destination pin (physical px) and status banner.
    bool destVisible = false;
    float destLeft = 0.f, destTop = 0.f;
    bool statusVisible = false;
    Rml::String statusText;
    // Explicit box, physical px. .world is 0x0, so an auto-sized absolute box collapses.
    float statusWidth = 0.f, statusHeight = 0.f;

    // The hovered marker's or hotspot's tooltip, physical px.
    bool hintVisible = false;
    Rml::String hintText;
    Rml::String hintSubText;
    float hintLeft = 0.f, hintTop = 0.f;
    // Explicit box, physical px, measured from the text (same reason as the status banner).
    float hintWidth = 0.f, hintHeight = 0.f;
};
} // namespace mu::ui::window

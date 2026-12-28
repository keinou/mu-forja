#include "stdafx.h"
#include "UI/MuForja/DungeonBossOverlay.h"

#include "App/Platform/Windows/Winmain.h"
#include "Core/Globals/_define.h"
#include "Render/Renderer/MuRenderer.h"
#include "Render/Terrain/ZzzLodTerrain.h"
#include "Core/Globals/_TextureIndex.h"
#include "Render/Text/CUIRenderText.h"
#include "Render/Textures/ZzzOpenglUtil.h"
#include "Scenes/SceneCore.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>

namespace mu::ui::window
{
namespace
{
using Clock = std::chrono::steady_clock;

constexpr long long kBossWatchdogMs = 6000;
constexpr long long kImpactFlashMs = 250;
constexpr int kSegments = 36;
constexpr float kGroundLift = 12.0f;
constexpr float kPi = 3.14159265358979f;

struct BossState
{
    bool valid = false;
    std::wstring name;
    std::wstring tierLabel;
    long long hp = 0;
    long long maxHp = 0;
    bool shield = false;
    std::wstring castName;
    long long castRemainMs = 0;
    long long castTotalMs = 0;
    Clock::time_point castReceived{};
};

struct Telegraph
{
    std::wstring id;
    bool safe = false;
    float tileX = 0.f;
    float tileY = 0.f;
    float radiusTiles = 1.f;
    long long durationMs = 1000;
    Clock::time_point start{};
};

BossState g_boss;
std::vector<Telegraph> g_telegraphs;
Clock::time_point g_lastTelemetry{};
bool g_haveTelemetry = false;

long long MsSince(Clock::time_point t)
{
    return std::chrono::duration_cast<std::chrono::milliseconds>(Clock::now() - t).count();
}

void ClearAll()
{
    g_boss = BossState{};
    g_telegraphs.clear();
    g_haveTelemetry = false;
}

// Drops expired telegraphs and applies the watchdog / scene checks.
void Prune()
{
    if (SceneFlag != MAIN_SCENE)
    {
        if (g_haveTelemetry || g_boss.valid || !g_telegraphs.empty())
            ClearAll();
        return;
    }
    if (g_haveTelemetry && MsSince(g_lastTelemetry) > kBossWatchdogMs)
    {
        ClearAll();
        return;
    }
    g_telegraphs.erase(std::remove_if(g_telegraphs.begin(), g_telegraphs.end(),
                                     [](const Telegraph& t) { return MsSince(t.start) >= t.durationMs + kImpactFlashMs; }),
                       g_telegraphs.end());
}

std::vector<std::wstring> Split(const std::wstring& s)
{
    std::vector<std::wstring> out;
    size_t start = 0;
    while (true)
    {
        const size_t p = s.find(L'|', start);
        if (p == std::wstring::npos)
        {
            out.push_back(s.substr(start));
            break;
        }
        out.push_back(s.substr(start, p - start));
        start = p + 1;
    }
    return out;
}

long long ToLL(const std::wstring& s, long long def = 0)
{
    if (s.empty())
        return def;
    wchar_t* end = nullptr;
    const long long v = wcstoll(s.c_str(), &end, 10);
    return end == s.c_str() ? def : v;
}

float ToF(const std::wstring& s, float def = 0.f)
{
    if (s.empty())
        return def;
    wchar_t* end = nullptr;
    const float v = wcstof(s.c_str(), &end);
    return end == s.c_str() ? def : v;
}

std::uint32_t Abgr(int r, int g, int b, float a)
{
    const auto A = static_cast<std::uint32_t>(std::clamp(a, 0.f, 1.f) * 255.f + 0.5f);
    return (A << 24) | (static_cast<std::uint32_t>(b) << 16) | (static_cast<std::uint32_t>(g) << 8)
           | static_cast<std::uint32_t>(r);
}

unsigned int Argb(int r, int g, int b, float a)
{
    const auto A = static_cast<unsigned int>(std::clamp(a, 0.f, 1.f) * 255.f + 0.5f);
    return (A << 24) | (static_cast<unsigned int>(r) << 16) | (static_cast<unsigned int>(g) << 8)
           | static_cast<unsigned int>(b);
}

mu::Vertex3D V(float x, float y, std::uint32_t c)
{
    return mu::Vertex3D{x, y, RequestTerrainHeight(x, y) + kGroundLift, 0.f, 0.f, 1.f, 0.f, 0.f, c};
}

// Both windings so the ground faces survive back-face culling from any camera angle.
void PushTri(std::vector<mu::Vertex3D>& out, const mu::Vertex3D& a, const mu::Vertex3D& b, const mu::Vertex3D& c)
{
    out.push_back(a);
    out.push_back(b);
    out.push_back(c);
    out.push_back(a);
    out.push_back(c);
    out.push_back(b);
}

void AddDisc(std::vector<mu::Vertex3D>& out, float cx, float cy, float radius, std::uint32_t c)
{
    if (radius <= 1.f)
        return;
    const mu::Vertex3D center = V(cx, cy, c);
    for (int i = 0; i < kSegments; ++i)
    {
        const float a0 = 2.f * kPi * static_cast<float>(i) / kSegments;
        const float a1 = 2.f * kPi * static_cast<float>(i + 1) / kSegments;
        PushTri(out, center, V(cx + std::cos(a0) * radius, cy + std::sin(a0) * radius, c),
                V(cx + std::cos(a1) * radius, cy + std::sin(a1) * radius, c));
    }
}

void AddRing(std::vector<mu::Vertex3D>& out, float cx, float cy, float inner, float outer, std::uint32_t c)
{
    if (outer <= 1.f || outer <= inner)
        return;
    inner = std::max(0.f, inner);
    for (int i = 0; i < kSegments; ++i)
    {
        const float a0 = 2.f * kPi * static_cast<float>(i) / kSegments;
        const float a1 = 2.f * kPi * static_cast<float>(i + 1) / kSegments;
        const mu::Vertex3D i0 = V(cx + std::cos(a0) * inner, cy + std::sin(a0) * inner, c);
        const mu::Vertex3D o0 = V(cx + std::cos(a0) * outer, cy + std::sin(a0) * outer, c);
        const mu::Vertex3D i1 = V(cx + std::cos(a1) * inner, cy + std::sin(a1) * inner, c);
        const mu::Vertex3D o1 = V(cx + std::cos(a1) * outer, cy + std::sin(a1) * outer, c);
        PushTri(out, i0, o0, o1);
        PushTri(out, i0, o1, i1);
    }
}

// Ring band whose colour/alpha can differ between inner and outer edge (soft glow falloff).
void AddRingShaded(std::vector<mu::Vertex3D>& out, float cx, float cy, float inner, float outer, std::uint32_t cInner,
                   std::uint32_t cOuter)
{
    if (outer <= 1.f || outer <= inner)
        return;
    inner = std::max(0.f, inner);
    for (int i = 0; i < kSegments * 2; ++i)
    {
        const float a0 = 2.f * kPi * static_cast<float>(i) / (kSegments * 2);
        const float a1 = 2.f * kPi * static_cast<float>(i + 1) / (kSegments * 2);
        const mu::Vertex3D i0 = V(cx + std::cos(a0) * inner, cy + std::sin(a0) * inner, cInner);
        const mu::Vertex3D o0 = V(cx + std::cos(a0) * outer, cy + std::sin(a0) * outer, cOuter);
        const mu::Vertex3D i1 = V(cx + std::cos(a1) * inner, cy + std::sin(a1) * inner, cInner);
        const mu::Vertex3D o1 = V(cx + std::cos(a1) * outer, cy + std::sin(a1) * outer, cOuter);
        PushTri(out, i0, o0, o1);
        PushTri(out, i0, o1, i1);
    }
}

// Glowing band: transparent edges fading into a bright core line (additive).
void AddGlowBand(std::vector<mu::Vertex3D>& out, float cx, float cy, float r, float halfWidth, std::uint32_t core,
                 std::uint32_t edge)
{
    AddRingShaded(out, cx, cy, r - halfWidth, r, edge, core);
    AddRingShaded(out, cx, cy, r, r + halfWidth, core, edge);
}

// Rotating dashed arcane arcs.
void AddDashedRing(std::vector<mu::Vertex3D>& out, float cx, float cy, float inner, float outer, int dashes, float duty,
                   float rotation, std::uint32_t c)
{
    if (outer <= inner || dashes <= 0)
        return;
    const int steps = 4;
    for (int d = 0; d < dashes; ++d)
    {
        const float base = rotation + 2.f * kPi * static_cast<float>(d) / dashes;
        const float span = 2.f * kPi / dashes * duty;
        for (int s = 0; s < steps; ++s)
        {
            const float a0 = base + span * static_cast<float>(s) / steps;
            const float a1 = base + span * static_cast<float>(s + 1) / steps;
            const mu::Vertex3D i0 = V(cx + std::cos(a0) * inner, cy + std::sin(a0) * inner, c);
            const mu::Vertex3D o0 = V(cx + std::cos(a0) * outer, cy + std::sin(a0) * outer, c);
            const mu::Vertex3D i1 = V(cx + std::cos(a1) * inner, cy + std::sin(a1) * inner, c);
            const mu::Vertex3D o1 = V(cx + std::cos(a1) * outer, cy + std::sin(a1) * outer, c);
            PushTri(out, i0, o0, o1);
            PushTri(out, i0, o1, i1);
        }
    }
}

// Thin radial rune spokes.
void AddSpokes(std::vector<mu::Vertex3D>& out, float cx, float cy, float r0, float r1, int count, float rotation,
               float halfWidth, std::uint32_t cIn, std::uint32_t cOut)
{
    for (int k = 0; k < count; ++k)
    {
        const float a = rotation + 2.f * kPi * static_cast<float>(k) / count;
        const float nx = -std::sin(a) * halfWidth;
        const float ny = std::cos(a) * halfWidth;
        const float x0 = cx + std::cos(a) * r0, y0 = cy + std::sin(a) * r0;
        const float x1 = cx + std::cos(a) * r1, y1 = cy + std::sin(a) * r1;
        PushTri(out, V(x0 - nx, y0 - ny, cIn), V(x0 + nx, y0 + ny, cIn), V(x1 + nx, y1 + ny, cOut));
        PushTri(out, V(x0 - nx, y0 - ny, cIn), V(x1 + nx, y1 + ny, cOut), V(x1 - nx, y1 - ny, cOut));
    }
}

// Soft additive radial glow disc: bright centre fading to transparent rim.
void AddGlowDisc(std::vector<mu::Vertex3D>& out, float cx, float cy, float radius, std::uint32_t center, std::uint32_t rim)
{
    if (radius <= 1.f)
        return;
    const mu::Vertex3D c = V(cx, cy, center);
    for (int i = 0; i < kSegments; ++i)
    {
        const float a0 = 2.f * kPi * static_cast<float>(i) / kSegments;
        const float a1 = 2.f * kPi * static_cast<float>(i + 1) / kSegments;
        PushTri(out, c, V(cx + std::cos(a0) * radius, cy + std::sin(a0) * radius, rim),
                V(cx + std::cos(a1) * radius, cy + std::sin(a1) * radius, rim));
    }
}

// Native MU terrain decal (additive), tinted by `light`.
void DrawGroundDecal(int texture, float cx, float cy, float sizeTiles, float rotationDeg, float r, float g, float b,
                     float alpha)
{
    vec3_t light;
    Vector(r, g, b, light);
    RenderTerrainAlphaBitmap(texture, cx, cy, sizeTiles, sizeTiles, light, rotationDeg, alpha, kGroundLift - 4.f);
}
} // namespace

bool HandleDungeonTelemetryMessage(const wchar_t* text)
{
    if (text == nullptr)
        return false;
    std::wstring s(text);
    while (!s.empty() && (s.back() == L'\0' || s.back() == L'\r' || s.back() == L'\n' || s.back() == L' '))
        s.pop_back();
    constexpr const wchar_t* kSeasonPrefix = L"000000000";
    if (s.rfind(kSeasonPrefix, 0) == 0)
        s.erase(0, 9);
    if (s.rfind(L"@@DG|", 0) != 0)
        return false;

    const std::vector<std::wstring> f = Split(s);
    // f[0] = "@@DG", f[1] = kind
    if (f.size() < 2)
        return true;
    const std::wstring& kind = f[1];
    if (kind == L"CLEAR")
    {
        ClearAll();
        return true;
    }
    if (kind == L"BOSS")
    {
        // @@DG|BOSS|name|tierLabel|hp|maxHp|shield|castName|castRemainMs|castTotalMs
        BossState b;
        b.valid = true;
        if (f.size() > 2) b.name = f[2];
        if (f.size() > 3) b.tierLabel = f[3];
        if (f.size() > 4) b.hp = ToLL(f[4]);
        if (f.size() > 5) b.maxHp = ToLL(f[5]);
        if (f.size() > 6) b.shield = ToLL(f[6]) != 0;
        if (f.size() > 7) b.castName = f[7];
        if (f.size() > 8) b.castRemainMs = ToLL(f[8]);
        if (f.size() > 9) b.castTotalMs = ToLL(f[9]);
        b.castReceived = Clock::now();
        g_boss = std::move(b);
        g_lastTelemetry = Clock::now();
        g_haveTelemetry = true;
        return true;
    }
    if (kind == L"AOE")
    {
        // @@DG|AOE|id|danger|safe|tileX|tileY|radiusTiles|durationMs
        if (f.size() < 8)
            return true;
        Telegraph t;
        t.id = f[2];
        t.safe = f[3] == L"safe";
        t.tileX = ToF(f[4]);
        t.tileY = ToF(f[5]);
        t.radiusTiles = std::max(0.25f, ToF(f[6], 1.f));
        t.durationMs = std::max(1LL, ToLL(f[7], 1000));
        t.start = Clock::now();
        auto it = std::find_if(g_telegraphs.begin(), g_telegraphs.end(), [&](const Telegraph& e) { return e.id == t.id; });
        if (it != g_telegraphs.end())
            *it = t;
        else
            g_telegraphs.push_back(t);
        // Keep telegraphs alive even if the boss bar packets pause briefly.
        if (!g_haveTelemetry)
        {
            g_lastTelemetry = Clock::now();
            g_haveTelemetry = true;
        }
        return true;
    }
    return true; // unknown @@DG| message: still hide it from the player
}

void RenderDungeonTelegraphs3D()
{
    Prune();
    if (g_telegraphs.empty() || SceneFlag != MAIN_SCENE)
        return;

    std::vector<mu::Vertex3D> tris;
    tris.reserve(g_telegraphs.size() * kSegments * 6 * 12);

    const float timeSec = static_cast<float>(WorldTime) * 0.001f;
    const std::uint32_t kClear = Abgr(0, 0, 0, 0.f);

    // 1) Native MU magic-circle textures, additive, laid on the terrain (same technique as the Crywolf altar circles).
    EnableAlphaBlend();
    for (const Telegraph& t : g_telegraphs)
    {
        const long long elapsed = MsSince(t.start);
        const float progress = std::clamp(static_cast<float>(elapsed) / static_cast<float>(t.durationMs), 0.f, 1.f);
        const bool impact = elapsed >= t.durationMs;
        const float cx = (t.tileX + 0.5f) * TERRAIN_SCALE;
        const float cy = (t.tileY + 0.5f) * TERRAIN_SCALE;
        const float diameter = t.radiusTiles * 2.f;
        const float pulse = 0.5f + 0.5f * std::sin(timeSec * 6.f);
        const float rot = timeSec * 25.f;

        if (!t.safe)
        {
            const float heat = std::clamp((progress - 0.6f) / 0.4f, 0.f, 1.f); // heats up in the last 40%
            // Outer boundary: native glowing ring texture (Magic_Ground1) in fiery red-orange.
            DrawGroundDecal(BITMAP_MAGIC, cx, cy, diameter * 1.04f, rot * 0.4f, 1.0f, 0.28f + 0.30f * heat, 0.08f,
                            0.85f + 0.15f * pulse);
            // Inner rotating arcane circle (Magic_Ground2 radial rune burst), counter-rotating.
            DrawGroundDecal(BITMAP_MAGIC + 1, cx, cy, diameter * 0.92f, -rot, 0.95f, 0.22f + 0.35f * heat, 0.06f,
                            0.35f + 0.35f * progress);
            // Expanding charge wave: luminous ring texture growing from the centre to the rim.
            const float wave = std::max(0.15f, progress);
            DrawGroundDecal(BITMAP_MAGIC, cx, cy, diameter * wave, rot * 1.5f, 1.0f, 0.45f + 0.35f * heat, 0.12f + 0.25f * heat,
                            0.55f + 0.40f * progress);
            if (impact)
            {
                const float fade = 1.f - std::clamp(static_cast<float>(elapsed - t.durationMs) / kImpactFlashMs, 0.f, 1.f);
                DrawGroundDecal(BITMAP_MAGIC + 1, cx, cy, diameter * 1.1f, rot, 1.0f, 0.85f, 0.55f, fade);
            }
        }
        else
        {
            // Sanctuary: celestial gold ring + pale ice-blue inner rune burst, counter-rotating.
            DrawGroundDecal(BITMAP_MAGIC, cx, cy, diameter * 1.04f, -rot * 0.5f, 1.0f, 0.84f, 0.36f, 0.90f + 0.10f * pulse);
            DrawGroundDecal(BITMAP_MAGIC + 1, cx, cy, diameter * 0.90f, rot, 0.55f, 0.82f, 1.0f, 0.45f + 0.20f * pulse);
            DrawGroundDecal(BITMAP_MAGIC, cx, cy, diameter * (0.55f + 0.08f * pulse), rot * 0.8f, 1.0f, 0.92f, 0.60f, 0.55f);
        }
    }

    // 2) Additive luminous geometry on top: crisp boundary cores, rotating rune dashes, spokes and charge waves.
    for (const Telegraph& t : g_telegraphs)
    {
        const long long elapsed = MsSince(t.start);
        const float progress = std::clamp(static_cast<float>(elapsed) / static_cast<float>(t.durationMs), 0.f, 1.f);
        const bool impact = elapsed >= t.durationMs;
        const float cx = (t.tileX + 0.5f) * TERRAIN_SCALE;
        const float cy = (t.tileY + 0.5f) * TERRAIN_SCALE;
        const float radius = t.radiusTiles * TERRAIN_SCALE;
        const float pulse = 0.5f + 0.5f * std::sin(timeSec * 6.f);
        const float rot = timeSec * 0.7f;
        const float w = std::max(6.f, radius * 0.035f);

        if (!t.safe)
        {
            const float heat = std::clamp((progress - 0.6f) / 0.4f, 0.f, 1.f);
            // Faint warm glow inside the circle, brighter as the cast completes.
            AddGlowDisc(tris, cx, cy, radius, Abgr(0xFF, 0x50, 0x18, 0.10f + 0.16f * progress + 0.10f * heat), kClear);
            // Outer boundary: wide soft bloom + crisp hot core edge.
            AddGlowBand(tris, cx, cy, radius, w * 3.2f, Abgr(0xFF, 0x3A, 0x10, 0.45f + 0.15f * pulse), kClear);
            AddGlowBand(tris, cx, cy, radius, w * 0.9f, Abgr(0xFF, 0xC0, 0x60, 0.95f), Abgr(0xFF, 0x50, 0x10, 0.35f));
            // Rotating rune dashes just inside the boundary.
            AddDashedRing(tris, cx, cy, radius * 0.80f, radius * 0.80f + w * 1.6f, 10, 0.62f, rot,
                          Abgr(0xFF, 0x8A, 0x2A, 0.55f + 0.25f * pulse));
            AddDashedRing(tris, cx, cy, radius * 0.52f, radius * 0.52f + w * 1.1f, 6, 0.5f, -rot * 1.4f,
                          Abgr(0xFF, 0xA0, 0x40, 0.40f + 0.20f * pulse));
            // Radial rune spokes.
            AddSpokes(tris, cx, cy, radius * 0.56f, radius * 0.78f, 8, rot * 0.5f + kPi / 8.f, w * 0.35f,
                      Abgr(0xFF, 0x70, 0x20, 0.10f), Abgr(0xFF, 0x90, 0x30, 0.45f));
            // Expanding charge wave.
            const float wr = radius * std::max(0.06f, progress);
            const int cr = 0xFF;
            const int cg = static_cast<int>(0x60 + 0x70 * heat);
            const int cb = static_cast<int>(0x18 + 0x40 * heat);
            AddGlowBand(tris, cx, cy, wr, w * (1.6f + 1.2f * progress), Abgr(cr, cg, cb, 0.55f + 0.40f * progress), kClear);
            AddGlowDisc(tris, cx, cy, wr, Abgr(cr, cg, cb, 0.10f + 0.18f * progress), Abgr(cr, cg, cb, 0.22f + 0.25f * progress));
            if (impact)
            {
                const float fade = 1.f - std::clamp(static_cast<float>(elapsed - t.durationMs) / kImpactFlashMs, 0.f, 1.f);
                AddGlowDisc(tris, cx, cy, radius, Abgr(0xFF, 0xF0, 0xC0, 0.85f * fade), Abgr(0xFF, 0xA0, 0x40, 0.55f * fade));
            }
        }
        else
        {
            // Soft golden sanctuary glow.
            AddGlowDisc(tris, cx, cy, radius, Abgr(0xFF, 0xD8, 0x70, 0.20f + 0.06f * pulse), Abgr(0xFF, 0xC8, 0x60, 0.06f));
            // Bright golden outer circle with bloom.
            AddGlowBand(tris, cx, cy, radius, w * 3.4f, Abgr(0xFF, 0xC8, 0x50, 0.45f + 0.15f * pulse), kClear);
            AddGlowBand(tris, cx, cy, radius, w * 0.9f, Abgr(0xFF, 0xF4, 0xC0, 0.98f), Abgr(0xFF, 0xC0, 0x50, 0.35f));
            // Rotating golden-cyan arcane arcs.
            AddDashedRing(tris, cx, cy, radius * 0.78f, radius * 0.78f + w * 1.5f, 12, 0.55f, -rot,
                          Abgr(0x9C, 0xE4, 0xFF, 0.55f + 0.30f * pulse));
            AddDashedRing(tris, cx, cy, radius * 0.50f, radius * 0.50f + w * 1.2f, 6, 0.6f, rot * 1.3f,
                          Abgr(0xFF, 0xE0, 0x80, 0.50f + 0.25f * pulse));
            AddSpokes(tris, cx, cy, radius * 0.20f, radius * 0.74f, 6, -rot * 0.6f, w * 0.3f,
                      Abgr(0xFF, 0xF0, 0xC0, 0.35f), Abgr(0xB0, 0xE8, 0xFF, 0.10f));
        }
    }

    if (!tris.empty())
    {
        DisableTexture();
        EnableAlphaBlend(); // additive glow, no depth writes
        mu::GetRenderer().SetCullFace(false);
        mu::GetRenderer().RenderTriangles(tris, 0u);
        mu::GetRenderer().SetCullFace(true);
    }
    DisableAlphaBlend();
    EnableAlphaTest();
}

// Text with a 1px black drop shadow, like the native MU fonts.
void DrawShadowText(int x, int y, const wchar_t* text, int boxWidth, int sort, int r, int g, int b)
{
    g_pRenderText->SetBgColor(0, 0, 0, 0);
    g_pRenderText->SetTextColor(0, 0, 0, 230);
    g_pRenderText->RenderText(x + 1, y + 1, text, boxWidth, 0, sort);
    g_pRenderText->SetTextColor(r, g, b, 255);
    g_pRenderText->RenderText(x, y, text, boxWidth, 0, sort);
}

// Vertical multi-band gradient fill made of thin horizontal strips.
void DrawGradientV(float x, float y, float w, float h, const unsigned int* colors, const float* stops, int count)
{
    if (w <= 0.f || h <= 0.f || count < 2)
        return;
    const int strips = std::max(2, static_cast<int>(h * 2.f));
    for (int i = 0; i < strips; ++i)
    {
        const float t0 = static_cast<float>(i) / strips;
        const float t1 = static_cast<float>(i + 1) / strips;
        const float tm = (t0 + t1) * 0.5f;
        int k = 0;
        while (k < count - 2 && tm > stops[k + 1])
            ++k;
        const float span = std::max(0.0001f, stops[k + 1] - stops[k]);
        const float f = std::clamp((tm - stops[k]) / span, 0.f, 1.f);
        auto ch = [&](int shift) {
            const float c0 = static_cast<float>((colors[k] >> shift) & 0xFF);
            const float c1 = static_cast<float>((colors[k + 1] >> shift) & 0xFF);
            return static_cast<int>(c0 + (c1 - c0) * f + 0.5f);
        };
        const float sy = y + h * t0;
        RenderColorQuadARGB(x, sy, w, h * (t1 - t0) + 0.25f, Argb(ch(16), ch(8), ch(0), 0.96f));
    }
}

// Small gold diamond ornament.
void DrawDiamond(float cx, float cy, float r, unsigned int fill, unsigned int edge)
{
    // Diamond approximated by stacked horizontal lines.
    const int steps = std::max(2, static_cast<int>(r * 2.f));
    for (int i = 0; i < steps; ++i)
    {
        const float t = (static_cast<float>(i) + 0.5f) / steps; // 0..1 top to bottom
        const float half = r * (1.f - std::fabs(t * 2.f - 1.f));
        RenderColorQuadARGB(cx - half, cy - r + r * 2.f * static_cast<float>(i) / steps, half * 2.f, r * 2.f / steps + 0.2f, edge);
    }
    for (int i = 1; i < steps - 1; ++i)
    {
        const float t = (static_cast<float>(i) + 0.5f) / steps;
        const float half = std::max(0.f, (r - 1.f) * (1.f - std::fabs(t * 2.f - 1.f)));
        RenderColorQuadARGB(cx - half, cy - r + r * 2.f * static_cast<float>(i) / steps, half * 2.f, r * 2.f / steps + 0.2f, fill);
    }
}

void RenderDungeonBossHud2D()
{
    Prune();
    if (!g_boss.valid || SceneFlag != MAIN_SCENE || g_pRenderText == nullptr)
        return;

    const float W = 232.f;
    const float X = (640.f - W) * 0.5f;
    const float Y = 14.f;
    const bool casting = !g_boss.castName.empty() && g_boss.castTotalMs > 0;
    const float titleH = 14.f;
    const float hpH = 11.f;
    const float castTextH = casting ? 11.f : 0.f;
    const float castH = 6.f;
    const float H = 4.f + titleH + 2.f + hpH + (casting ? 2.f + castTextH + castH : 0.f) + 4.f;

    // Ornate gothic frame: dark outer edge, antique gold-bronze trim, inner highlight, obsidian backing.
    RenderColorQuadARGB(X - 3.f, Y - 3.f, W + 6.f, H + 6.f, Argb(0x0A, 0x07, 0x05, 0.95f));
    RenderColorQuadARGB(X - 2.f, Y - 2.f, W + 4.f, H + 4.f, Argb(0x8A, 0x6A, 0x36, 0.98f));
    RenderColorQuadARGB(X - 1.f, Y - 1.f, W + 2.f, H + 2.f, Argb(0xC9, 0xA2, 0x5A, 0.95f));
    RenderColorQuadARGB(X, Y, W, H, Argb(0x3A, 0x2C, 0x18, 0.98f));
    // Obsidian backing with subtle vertical gradient.
    {
        const unsigned int bg[3] = {0xFF16121A, 0xFF0A080C, 0xFF050406};
        const float bs[3] = {0.f, 0.55f, 1.f};
        DrawGradientV(X + 1.f, Y + 1.f, W - 2.f, H - 2.f, bg, bs, 3);
    }
    // Inner highlight line along the top.
    RenderColorQuadARGB(X + 1.f, Y + 1.f, W - 2.f, 0.6f, Argb(0xE8, 0xCC, 0x8A, 0.35f));

    // Corner diamonds.
    const unsigned int dEdge = Argb(0x2A, 0x1E, 0x0C, 1.f);
    const unsigned int dFill = Argb(0xFF, 0xD2, 0x57, 1.f);
    DrawDiamond(X - 1.5f, Y - 1.5f, 3.6f, dFill, dEdge);
    DrawDiamond(X + W + 1.5f, Y - 1.5f, 3.6f, dFill, dEdge);
    DrawDiamond(X - 1.5f, Y + H + 1.5f, 3.6f, dFill, dEdge);
    DrawDiamond(X + W + 1.5f, Y + H + 1.5f, 3.6f, dFill, dEdge);

    const float pct = g_boss.maxHp > 0 ? std::clamp(static_cast<float>(g_boss.hp) / static_cast<float>(g_boss.maxHp), 0.f, 1.f) : 0.f;
    const float barX = X + 7.f;
    const float barW = W - 14.f;
    const float titleY = Y + 4.f;
    const float divY = titleY + titleH;
    const float hpY = divY + 2.f;

    // Divider rule under the title.
    RenderColorQuadARGB(X + 6.f, divY, W - 12.f, 0.6f, Argb(0x7D, 0x67, 0x42, 0.85f));
    RenderColorQuadARGB(X + W * 0.5f - 14.f, divY - 0.3f, 28.f, 1.1f, Argb(0xC9, 0xA2, 0x5A, 0.95f));

    // HP track: recessed dark with inner border.
    RenderColorQuadARGB(barX - 1.f, hpY - 1.f, barW + 2.f, hpH + 2.f, Argb(0x6E, 0x56, 0x30, 0.95f));
    RenderColorQuadARGB(barX, hpY, barW, hpH, Argb(0x12, 0x06, 0x06, 0.98f));
    RenderColorQuadARGB(barX, hpY, barW, 1.f, Argb(0x00, 0x00, 0x00, 0.75f));

    const float fillW = (barW - 2.f) * pct;
    if (fillW > 0.f)
    {
        if (g_boss.shield)
        {
            const unsigned int c[4] = {0xFFFFF0B0, 0xFFFFD257, 0xFFD9971A, 0xFF7A4E08};
            const float st[4] = {0.f, 0.30f, 0.72f, 1.f};
            DrawGradientV(barX + 1.f, hpY + 1.f, fillW, hpH - 2.f, c, st, 4);
        }
        else
        {
            // Glossy ruby: specular highlight top 30%, blood crimson middle, deep dark crimson bottom.
            const unsigned int c[5] = {0xFFFF8A7A, 0xFFF0403A, 0xFFC4161C, 0xFF7A0A10, 0xFF4A0508};
            const float st[5] = {0.f, 0.14f, 0.34f, 0.75f, 1.f};
            DrawGradientV(barX + 1.f, hpY + 1.f, fillW, hpH - 2.f, c, st, 5);
        }
        // Gloss line.
        RenderColorQuadARGB(barX + 1.f, hpY + 1.f, fillW, 0.7f, Argb(0xFF, 0xFF, 0xFF, 0.35f));
    }
    // Phase tick marks at 25% / 50% / 75%.
    for (int i = 1; i <= 3; ++i)
    {
        const float tx = barX + 1.f + (barW - 2.f) * 0.25f * static_cast<float>(i);
        RenderColorQuadARGB(tx, hpY + 1.f, 0.7f, hpH - 2.f, Argb(0x00, 0x00, 0x00, 0.55f));
        RenderColorQuadARGB(tx + 0.7f, hpY + 1.f, 0.4f, hpH - 2.f, Argb(0xFF, 0xE0, 0xA0, 0.22f));
    }

    float castTextY = hpY + hpH + 2.f;
    float castY = castTextY + castTextH;
    float castProgress = 0.f;
    long long castRemain = 0;
    if (casting)
    {
        castRemain = std::max(0LL, g_boss.castRemainMs - MsSince(g_boss.castReceived));
        castProgress = std::clamp(1.f - static_cast<float>(castRemain) / static_cast<float>(g_boss.castTotalMs), 0.f, 1.f);
        RenderColorQuadARGB(barX - 1.f, castY - 1.f, barW + 2.f, castH + 2.f, Argb(0x6E, 0x56, 0x30, 0.95f));
        RenderColorQuadARGB(barX, castY, barW, castH, Argb(0x10, 0x08, 0x04, 0.98f));
        const float cw = (barW - 2.f) * castProgress;
        if (cw > 0.f)
        {
            const unsigned int c[4] = {0xFFFFE08A, 0xFFF5A623, 0xFFE0561A, 0xFF8A2408};
            const float st[4] = {0.f, 0.3f, 0.7f, 1.f};
            DrawGradientV(barX + 1.f, castY + 1.f, cw, castH - 2.f, c, st, 4);
        }
    }
    EnableAlphaTest();

    // Title row.
    g_pRenderText->SetFont(g_hFontBold);
    const int ty = static_cast<int>(titleY + 1.f);
    DrawShadowText(static_cast<int>(X + 8.f), ty, g_boss.name.c_str(), 0, RT3_SORT_LEFT, 0xF8, 0xEC, 0xC8);
    if (!g_boss.tierLabel.empty())
        DrawShadowText(static_cast<int>(X), ty, g_boss.tierLabel.c_str(), static_cast<int>(W), RT3_SORT_CENTER, 0xF5, 0xA6, 0x23);
    wchar_t buf[64];
    mu_swprintf(buf, L"%d%%", static_cast<int>(pct * 100.f + 0.5f));
    DrawShadowText(static_cast<int>(X), ty, buf, static_cast<int>(W - 8.f), RT3_SORT_RIGHT, 0xF4, 0xEF, 0xE4);

    if (g_boss.shield)
        DrawShadowText(static_cast<int>(barX), static_cast<int>(hpY + 1.f), L"ESCUDO \u2014 QUEBRE OS CRISTAIS",
                       static_cast<int>(barW), RT3_SORT_CENTER, 0xFF, 0xF6, 0xDC);

    if (casting)
    {
        // Skill name + timer on their own dark row above the thin cast bar: always legible.
        g_pRenderText->SetFont(g_hFont);
        const int cy = static_cast<int>(castTextY);
        DrawShadowText(static_cast<int>(barX + 2.f), cy, g_boss.castName.c_str(), 0, RT3_SORT_LEFT, 0xFF, 0xF4, 0xE0);
        mu_swprintf(buf, L"%.1fs", static_cast<double>(castRemain) / 1000.0);
        DrawShadowText(static_cast<int>(barX), cy, buf, static_cast<int>(barW - 2.f), RT3_SORT_RIGHT, 0xFF, 0xF4, 0xE0);
    }
    g_pRenderText->SetFont(g_hFont);
    g_pRenderText->SetTextColor(0xFF, 0xFF, 0xFF, 0xFF);
}
} // namespace mu::ui::window

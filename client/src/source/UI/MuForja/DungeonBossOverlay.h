#pragma once

namespace mu::ui::window
{
    // Silent dungeon telemetry from OpenMU (@@DG|BOSS|..., @@DG|AOE|..., @@DG|CLEAR), delivered as
    // 0x0D server messages (MessageType.BlueNormal). Returns true when the text was a telemetry
    // message and was consumed; the caller must then NOT show it in chat or the notice banner.
    // Accepts an optional leading "000000000" prefix (added by OpenMU for Season > 0 clients).
    bool HandleDungeonTelemetryMessage(const wchar_t* text);

    // 3D ground telegraphs (danger AoE / safe zone rings). Call inside the 3D world pass while the
    // world projection/modelview are active.
    void RenderDungeonTelegraphs3D();

    // Top-center Boss HP & cast bar HUD. Call inside the 2D (BeginBitmap) pass of MAIN_SCENE.
    void RenderDungeonBossHud2D();
}

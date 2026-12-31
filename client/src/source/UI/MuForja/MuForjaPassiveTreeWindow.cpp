#include "stdafx.h"
#include "UI/MuForja/MuForjaPassiveTreeWindow.h"
#include "UI/MuForja/PassiveTreeCatalogData.h"
#include "Network/Server/WSclient.h"

#include "Core/Utilities/StringUtils.h"
#include "Engine/Object/ZzzCharacter.h"
#include "UI/Core/WindowSystem.h"
#include "UI/RmlBridge/RmlPointer.h"

#include <RmlUi/Core/Context.h>
#include <RmlUi/Core/Element.h>
#include "Scenes/SceneCore.h"

#include <RmlUi/Core/DataModelHandle.h>
#include <RmlUi/Core/ElementDocument.h>
#include <RmlUi/Core/Event.h>

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <queue>
#include <sstream>

using namespace mu::ui::window;
using namespace mu::ui::window::passive_tree_data;

namespace
{
CMuForjaPassiveTreeWindow* g_PassiveTreeInstance = nullptr;
constexpr float kViewportW = 496.0f;
constexpr float kViewportH = 316.0f;

std::vector<std::string> SplitPipe(const std::string& s)
{
    std::vector<std::string> out;
    std::stringstream ss(s);
    std::string item;
    while (std::getline(ss, item, '|'))
        out.push_back(item);
    return out;
}

const char* KindLabel(NodeKind k)
{
    switch (k)
    {
    case NodeKind::Start: return "Início de Classe";
    case NodeKind::Notable: return "Notável";
    case NodeKind::Keystone: return "Keystone";
    case NodeKind::Socket: return "Engaste de Joia";
    default: return "Nó Pequeno";
    }
}

std::string FormatZen(int zen)
{
    std::string s = std::to_string(zen);
    std::string out;
    int cnt = 0;
    for (int i = static_cast<int>(s.size()) - 1; i >= 0; --i)
    {
        if (cnt > 0 && cnt % 3 == 0)
            out.push_back('.');
        out.push_back(s[i]);
        cnt++;
    }
    std::reverse(out.begin(), out.end());
    return out + " Zen";
}

std::string FormatError(const std::string& code)
{
    if (code == "NAO_LIGADO") return "Só é possível alocar um nó ligado a outro já alocado.";
    if (code == "SEM_PONTOS") return "Sem pontos disponíveis.";
    if (code == "DESCONECTA") return "Não dá para remover: outros nós ficariam desconectados.";
    if (code == "FORA_DA_ZONA_SEGURA") return "Respec só é permitido na zona segura (fora de Dungeon/evento).";
    if (code == "SEM_CUSTO") return "Zen ou Jewel of Creation insuficientes.";
    if (code == "LIMITE_DIARIO") return "Limite de 3 respecs completos por dia atingido.";
    if (code == "COOLDOWN") return "Aguarde alguns segundos antes de outro respec.";
    if (code == "JA_ALOCADO") return "Este nó já está alocado.";
    if (code == "NO_INICIAL") return "O início de classe não pode ser removido.";
    return "Ação recusada: " + code;
}

// Liang-Barsky clip of segment (x0,y0)-(x1,y1) against [xmin,xmax] x [ymin,ymax].
bool ClipSegmentToRect(float& x0, float& y0, float& x1, float& y1, float xmin, float ymin, float xmax, float ymax)
{
    const float dx = x1 - x0;
    const float dy = y1 - y0;
    float t0 = 0.0f;
    float t1 = 1.0f;
    const float p[4] = {-dx, dx, -dy, dy};
    const float q[4] = {x0 - xmin, xmax - x0, y0 - ymin, ymax - y0};
    for (int i = 0; i < 4; ++i)
    {
        if (p[i] == 0.0f)
        {
            if (q[i] < 0.0f)
                return false;
            continue;
        }
        const float r = q[i] / p[i];
        if (p[i] < 0.0f)
        {
            if (r > t1) return false;
            if (r > t0) t0 = r;
        }
        else
        {
            if (r < t0) return false;
            if (r < t1) t1 = r;
        }
    }
    const float nx0 = x0 + t0 * dx;
    const float ny0 = y0 + t0 * dy;
    const float nx1 = x0 + t1 * dx;
    const float ny1 = y0 + t1 * dy;
    x0 = nx0; y0 = ny0; x1 = nx1; y1 = ny1;
    return true;
}

float NodeDrawSize(NodeKind kind, float zoom)
{
    float baseSize = 9.0f;
    switch (kind)
    {
    case NodeKind::Start: baseSize = 22.0f; break;
    case NodeKind::Keystone: baseSize = 18.0f; break;
    case NodeKind::Notable: baseSize = 14.0f; break;
    case NodeKind::Socket: baseSize = 13.0f; break;
    default: baseSize = 9.0f; break;
    }
    return std::clamp(baseSize * (0.65f + zoom * 0.9f), 6.0f, 30.0f);
}

std::vector<std::vector<int>> BuildAdjacency()
{
    std::vector<std::vector<int>> adj(kNodeCount + 1);
    for (int i = 0; i < kEdgeCount; ++i)
    {
        const int a = kEdges[i].a;
        const int b = kEdges[i].b;
        if (a >= 1 && a <= kNodeCount && b >= 1 && b <= kNodeCount)
        {
            adj[a].push_back(b);
            adj[b].push_back(a);
        }
    }
    return adj;
}

const std::vector<std::vector<int>>& GetAdj()
{
    static const std::vector<std::vector<int>> adj = BuildAdjacency();
    return adj;
}
} // namespace

bool mu::ui::window::HandlePassiveTreeTelemetryMessage(const wchar_t* text)
{
    if (!text)
        return false;
    std::string utf8 = StringUtils::WideToNarrow(text);
    // Strip optional OpenMU nine-zero prefix if present
    if (utf8.rfind("000000000", 0) == 0)
        utf8.erase(0, 9);
    if (utf8.rfind("@@PT|", 0) != 0)
        return false;
    if (g_PassiveTreeInstance)
        g_PassiveTreeInstance->OnServerMessage(utf8);
    return true;
}

CMuForjaPassiveTreeWindow::CMuForjaPassiveTreeWindow()
{
    g_PassiveTreeInstance = this;
}

CMuForjaPassiveTreeWindow::~CMuForjaPassiveTreeWindow()
{
    if (g_PassiveTreeInstance == this)
        g_PassiveTreeInstance = nullptr;
    Release();
}

bool CMuForjaPassiveTreeWindow::Create(CManager* pNewUIMng)
{
    if (!pNewUIMng)
        return false;
    m_pNewUIMng = pNewUIMng;
    m_pNewUIMng->AddUIObj(INTERFACE_MUFORJA_PASSIVE_TREE, this);
    m_View.Ensure();
    Show(false);
    return true;
}

void CMuForjaPassiveTreeWindow::Release()
{
    m_View.Release();
    if (m_pNewUIMng)
    {
        m_pNewUIMng->RemoveUIObj(INTERFACE_MUFORJA_PASSIVE_TREE);
        m_pNewUIMng = nullptr;
    }
}

void CMuForjaPassiveTreeWindow::Show(bool bShow)
{
    CObject::Show(bShow);
    SyncVisibility();
    if (bShow)
    {
        CenterOnClassStart();
        RebuildViewport();
        SendCommand("/arvore");
    }
}

void CMuForjaPassiveTreeWindow::Toggle()
{
    Show(!IsVisible());
}

void CMuForjaPassiveTreeWindow::SyncVisibility()
{
    Rml::ElementDocument* doc = m_View.Document();
    if (!doc)
        return;
    const bool want = IsVisible() && SceneFlag == MAIN_SCENE;
    if (want && !m_DocShown)
        doc->Show();
    else if (!want && m_DocShown)
        doc->Hide();
    m_DocShown = want;
}

void CMuForjaPassiveTreeWindow::OnServerMessage(const std::string& utf8)
{
    std::lock_guard<std::mutex> lock(m_Mutex);
    m_PendingMessages.push_back(utf8);
}

void CMuForjaPassiveTreeWindow::SendCommand(const std::string& ascii)
{
    if (!SocketClient || !Hero)
        return;
    std::wstring wcmd(ascii.begin(), ascii.end());
    SocketClient->ToGameServer()->SendPublicChatMessage(MU_C16(Hero->ID), MU_C16(wcmd.c_str()));
}

int CMuForjaPassiveTreeWindow::FindClassStartNode() const
{
    for (int i = 0; i < kNodeCount; ++i)
    {
        if (kNodes[i].kind == NodeKind::Start && m_ClassCode == kNodes[i].classStart)
            return kNodes[i].id;
    }
    return 1;
}

void CMuForjaPassiveTreeWindow::CenterOnClassStart()
{
    const int sid = FindClassStartNode();
    if (sid >= 1 && sid <= kNodeCount)
    {
        m_CamX = kNodes[sid - 1].x;
        m_CamY = kNodes[sid - 1].y;
        m_Zoom = 0.42f;
    }
    else
    {
        m_CamX = 1000.0f;
        m_CamY = 1000.0f;
        m_Zoom = 0.24f;
    }
}

void CMuForjaPassiveTreeWindow::PanBy(float dx, float dy)
{
    m_CamX = std::clamp(m_CamX + dx / m_Zoom, 0.0f, 2000.0f);
    m_CamY = std::clamp(m_CamY + dy / m_Zoom, 0.0f, 2000.0f);
    RebuildViewport();
}

void CMuForjaPassiveTreeWindow::ZoomBy(float factor)
{
    m_Zoom = std::clamp(m_Zoom * factor, 0.15f, 1.25f);
    RebuildViewport();
}

bool CMuForjaPassiveTreeWindow::IsAllocated(int nodeId) const
{
    if (nodeId < 1 || nodeId > kNodeCount)
        return false;
    if (nodeId == FindClassStartNode())
        return true;
    return m_Allocated[nodeId];
}

bool CMuForjaPassiveTreeWindow::IsAdjacentToAllocated(int nodeId) const
{
    if (nodeId < 1 || nodeId > kNodeCount)
        return false;
    const auto& adj = GetAdj()[nodeId];
    for (int nb : adj)
    {
        if (IsAllocated(nb))
            return true;
    }
    return false;
}

bool CMuForjaPassiveTreeWindow::CanRemoveKeepingConnected(int nodeId) const
{
    const int startId = FindClassStartNode();
    if (nodeId == startId || !IsAllocated(nodeId))
        return false;
    std::array<bool, 320> vis{};
    std::queue<int> q;
    vis[startId] = true;
    q.push(startId);
    int visitedCount = 1;
    while (!q.empty())
    {
        int cur = q.front();
        q.pop();
        for (int nb : GetAdj()[cur])
        {
            if (nb != nodeId && IsAllocated(nb) && !vis[nb])
            {
                vis[nb] = true;
                visitedCount++;
                q.push(nb);
            }
        }
    }
    int totalAlloc = 0;
    for (int i = 1; i <= kNodeCount; ++i)
    {
        if (i != nodeId && IsAllocated(i))
            totalAlloc++;
    }
    return visitedCount == totalAlloc;
}

void CMuForjaPassiveTreeWindow::SelectNode(int nodeId)
{
    if (nodeId < 1 || nodeId > kNodeCount)
        return;
    m_SelectedId = nodeId;
    const auto& n = kNodes[nodeId - 1];
    Model& m = m_View.GetModel();
    m.selectedId = nodeId;
    m.selName = n.name;
    m.selKind = std::string(KindLabel(n.kind)) + " · " + n.region;
    m.selDesc = n.desc;

    const bool alloc = IsAllocated(nodeId);
    const int remaining = std::max(0, m_TotalPoints - m_SpentPoints);
    m.selCanAlloc = !alloc && n.kind != NodeKind::Start && n.enabled && remaining > 0 && IsAdjacentToAllocated(nodeId);
    m.selCanRemove = alloc && n.kind != NodeKind::Start && CanRemoveKeepingConnected(nodeId);

    const int singleZen = 500000 * std::max(1, m_Resets);
    m.removeCostText = "Remover (" + FormatZen(singleZen) + ")";
    if (n.kind == NodeKind::Start)
        m.selAction = (nodeId == FindClassStartNode()) ? "Seu ponto inicial (grátis)." : "Início de outra classe.";
    else if (alloc)
        m.selAction = m.selCanRemove ? "Alocado. Pode ser removido na zona segura." : "Alocado (outros nós dependem deste caminho).";
    else if (!n.enabled)
        m.selAction = "Indisponível no momento.";
    else if (!IsAdjacentToAllocated(nodeId))
        m.selAction = "Precisa estar ligado a um nó já alocado.";
    else if (remaining <= 0)
        m.selAction = "Sem pontos disponíveis.";
    else
        m.selAction = "Pronto para alocar (1 ponto).";

    {
        static const char* kFields[] = {
            "header_points", "header_sources", "status_msg", "zoom_label",
            "has_selection", "sel_name", "sel_tier", "sel_branch", "sel_state",
            "sel_effects", "sel_hint", "can_allocate", "can_deallocate",
            "respec_all_label", "respec_one_label", "edges", "nodes"
        };
        for (const char* f : kFields) m_View.MarkDirty(f);
    }
}

void CMuForjaPassiveTreeWindow::RebuildViewport()
{
    Model& m = m_View.GetModel();
    m.classCode = m_ClassCode;
    m.pointsText = std::to_string(m_SpentPoints) + " / " + std::to_string(m_TotalPoints);
    m.remainingText = std::to_string(std::max(0, m_TotalPoints - m_SpentPoints));
    m.sourcesText = std::to_string(m_Resets) + " RR · " + std::to_string(m_MasterLevel) + " ML · " + std::to_string(m_Pets) + " Pets";
    const int fullZen = 2000000 * std::max(1, m_Resets);
    m.fullRespecText = m_FreeRespec ? "Respec Completo (Grátis 1x)" : ("Respec Completo (1 JoC + " + FormatZen(fullZen) + ")");

    const float halfW = kViewportW * 0.5f;
    const float halfH = kViewportH * 0.5f;
    const int startId = FindClassStartNode();

    m.edges.clear();
    m.edges.reserve(kEdgeCount);
    char buf[192];
    for (int i = 0; i < kEdgeCount; ++i)
    {
        const auto& a = kNodes[kEdges[i].a - 1];
        const auto& b = kNodes[kEdges[i].b - 1];
        const float ax = (a.x - m_CamX) * m_Zoom + halfW;
        const float ay = (a.y - m_CamY) * m_Zoom + halfH;
        const float bx = (b.x - m_CamX) * m_Zoom + halfW;
        const float by = (b.y - m_CamY) * m_Zoom + halfH;

        // Clip the segment to the viewport rectangle. RmlUi overflow:hidden does not
        // reliably clip transformed elements, so edges are clipped on the CPU.
        float cx0 = ax, cy0 = ay, cx1 = bx, cy1 = by;
        if (!ClipSegmentToRect(cx0, cy0, cx1, cy1, 1.0f, 1.0f, kViewportW - 1.0f, kViewportH - 1.0f))
            continue;

        const float dx = bx - ax;
        const float dy = by - ay;
        const float len = std::sqrt(dx * dx + dy * dy);
        if (len < 1.0f)
            continue;
        const float angleDeg = std::atan2(dy, dx) * 57.2957795f;
        const bool on = IsAllocated(a.id) && IsAllocated(b.id);
        std::snprintf(buf, sizeof(buf),
            "left: %.1fdp; top: %.1fdp; width: %.1fdp; transform: rotate(%.2fdeg);",
            cx0, cy0, std::sqrt((cx1 - cx0) * (cx1 - cx0) + (cy1 - cy0) * (cy1 - cy0)), angleDeg);
        EdgeVm ev;
        ev.cls = on ? "pt-edge on" : "pt-edge";
        ev.style = buf;
        m.edges.push_back(std::move(ev));
    }

    m.nodes.clear();
    m.nodes.reserve(kNodeCount);
    for (int i = 0; i < kNodeCount; ++i)
    {
        const auto& n = kNodes[i];
        const float sx = (n.x - m_CamX) * m_Zoom + halfW;
        const float sy = (n.y - m_CamY) * m_Zoom + halfH;
        if (sx < -30 || sx > kViewportW + 30 || sy < -30 || sy > kViewportH + 30)
            continue;

        float baseSize = 9.0f;
        std::string cls = "pt-node ";
        switch (n.kind)
        {
        case NodeKind::Start: baseSize = 22.0f; cls += "k-start"; break;
        case NodeKind::Keystone: baseSize = 18.0f; cls += "k-keystone"; break;
        case NodeKind::Notable: baseSize = 14.0f; cls += "k-notable"; break;
        case NodeKind::Socket: baseSize = 13.0f; cls += "k-socket"; break;
        default: baseSize = 9.0f; cls += "k-small"; break;
        }
        const float sz = NodeDrawSize(n.kind, m_Zoom);
        // Rotated socket diamonds reach sz/sqrt(2) from the center.
        const float extent = (n.kind == NodeKind::Socket) ? sz * 0.7072f : sz * 0.5f;
        if (sx - extent < 0.0f || sy - extent < 0.0f || sx + extent > kViewportW || sy + extent > kViewportH)
            continue;
        const bool on = IsAllocated(n.id);
        const bool avail = !on && n.kind != NodeKind::Start && n.enabled && IsAdjacentToAllocated(n.id);
        if (on) cls += " on";
        else if (avail) cls += " avail";
        if (n.id == startId) cls += " my-start";
        if (n.id == m_SelectedId) cls += " sel";

        std::snprintf(buf, sizeof(buf),
            "left: %.1fdp; top: %.1fdp; width: %.1fdp; height: %.1fdp;",
            sx - sz * 0.5f, sy - sz * 0.5f, sz, sz);
        NodeVm nv;
        nv.id = n.id;
        nv.cls = cls;
        nv.label = (n.kind == NodeKind::Start) ? n.classStart : "";
        nv.style = buf;
        m.nodes.push_back(std::move(nv));
    }

    if (m_SelectedId >= 1 && m_SelectedId <= kNodeCount)
        SelectNode(m_SelectedId);
    else
        {
        static const char* kFields[] = {
            "header_points", "header_sources", "status_msg", "zoom_label",
            "has_selection", "sel_name", "sel_tier", "sel_branch", "sel_state",
            "sel_effects", "sel_hint", "can_allocate", "can_deallocate",
            "respec_all_label", "respec_one_label", "edges", "nodes"
        };
        for (const char* f : kFields) m_View.MarkDirty(f);
    }
}


bool CMuForjaPassiveTreeWindow::ViewportLocalDp(float mouseX, float mouseY, float& outX, float& outY) const
{
    Rml::ElementDocument* doc = m_View.Document();
    if (!doc)
        return false;
    Rml::Element* vp = doc->GetElementById("pt-viewport");
    if (!vp)
        return false;
    Rml::Vector2f p(mouseX, mouseY);
    if (!vp->Project(p))
        return false;
    // Content box origin, in window pixels, accounts for the viewport border and any ancestor transform.
    const Rml::Vector2f origin = vp->GetAbsoluteOffset(Rml::BoxArea::Content);
    float ratio = 1.0f;
    if (Rml::Context* ctx = doc->GetContext())
        ratio = ctx->GetDensityIndependentPixelRatio();
    if (ratio <= 0.0f)
        ratio = 1.0f;
    outX = (p.x - origin.x) / ratio;
    outY = (p.y - origin.y) / ratio;
    return true;
}

int CMuForjaPassiveTreeWindow::HitTestNode(float localX, float localY) const
{
    if (localX < 0.0f || localY < 0.0f || localX > kViewportW || localY > kViewportH)
        return 0;
    const float halfW = kViewportW * 0.5f;
    const float halfH = kViewportH * 0.5f;
    int best = 0;
    float bestDist = 1.0e9f;
    for (int i = 0; i < kNodeCount; ++i)
    {
        const auto& n = kNodes[i];
        const float sx = (n.x - m_CamX) * m_Zoom + halfW;
        const float sy = (n.y - m_CamY) * m_Zoom + halfH;
        const float sz = NodeDrawSize(n.kind, m_Zoom);
        // Slightly larger than the drawn node so small nodes stay easy to click at every zoom.
        float radius = sz * 0.5f + 4.0f;
        if (radius < 9.0f)
            radius = 9.0f;
        const float dx = localX - sx;
        const float dy = localY - sy;
        const float dist = std::sqrt(dx * dx + dy * dy);
        if (dist <= radius && dist < bestDist)
        {
            bestDist = dist;
            best = n.id;
        }
    }
    return best;
}

void CMuForjaPassiveTreeWindow::HandleViewportClick(float mouseX, float mouseY)
{
    float lx = 0.0f, ly = 0.0f;
    if (!ViewportLocalDp(mouseX, mouseY, lx, ly))
        return;
    const int nid = HitTestNode(lx, ly);
    if (nid <= 0)
        return;
    SelectNode(nid);
    if (m_View.GetModel().selCanAlloc)
        SendCommand("/arvore alocar " + std::to_string(nid));
}

void CMuForjaPassiveTreeWindow::ApplyPendingMessages()
{
    std::vector<std::string> batch;
    {
        std::lock_guard<std::mutex> lock(m_Mutex);
        if (m_PendingMessages.empty())
            return;
        batch.swap(m_PendingMessages);
    }

    bool dirty = false;
    Model& m = m_View.GetModel();
    for (const auto& msg : batch)
    {
        const auto parts = SplitPipe(msg);
        if (parts.size() < 3)
            continue;
        const std::string& kind = parts[1];
        if (kind == "ST" && parts.size() >= 10)
        {
            const bool classChanged = (m_ClassCode != parts[2]);
            m_ClassCode = parts[2];
            m_TotalPoints = std::atoi(parts[3].c_str());
            m_SpentPoints = std::atoi(parts[4].c_str());
            m_Resets = std::atoi(parts[5].c_str());
            m_MasterLevel = std::atoi(parts[6].c_str());
            m_Pets = std::atoi(parts[7].c_str());
            m_FreeRespec = (parts[8] == "1");

            m_Allocated.fill(false);
            const std::string& hex = parts[9];
            for (size_t bi = 0; bi + 1 < hex.size(); bi += 2)
            {
                unsigned int byteVal = 0;
                std::sscanf(hex.c_str() + bi, "%2x", &byteVal);
                const int byteIdx = static_cast<int>(bi / 2);
                for (int bit = 0; bit < 8; ++bit)
                {
                    const int nid = byteIdx * 8 + bit + 1;
                    if (nid <= kNodeCount && (byteVal & (1u << bit)))
                        m_Allocated[nid] = true;
                }
            }
            if (classChanged)
                CenterOnClassStart();
            dirty = true;
        }
        else if (kind == "OK" && parts.size() >= 4)
        {
            m.statusWarn = false;
            if (parts[2] == "alocar") m.statusText = "Nó alocado com sucesso.";
            else if (parts[2] == "remover") m.statusText = "Nó removido com sucesso.";
            else if (parts[2] == "respec") m.statusText = "Respec completo realizado!";
            dirty = true;
        }
        else if (kind == "ERR" && parts.size() >= 3)
        {
            m.statusWarn = true;
            m.statusText = FormatError(parts[2]);
            dirty = true;
        }
    }

    if (dirty)
        RebuildViewport();
}

void CMuForjaPassiveTreeWindow::BindModel(Rml::DataModelConstructor& c, Model& model)
{
    if (auto nh = c.RegisterStruct<NodeVm>())
    {
        nh.RegisterMember("id", &NodeVm::id);
        nh.RegisterMember("cls", &NodeVm::cls);
        nh.RegisterMember("label", &NodeVm::label);
        nh.RegisterMember("style", &NodeVm::style);
    }
    if (auto eh = c.RegisterStruct<EdgeVm>())
    {
        eh.RegisterMember("cls", &EdgeVm::cls);
        eh.RegisterMember("style", &EdgeVm::style);
    }
    c.RegisterArray<std::vector<NodeVm>>();
    c.RegisterArray<std::vector<EdgeVm>>();

    c.Bind("class_code", &model.classCode);
    c.Bind("points_text", &model.pointsText);
    c.Bind("remaining_text", &model.remainingText);
    c.Bind("sources_text", &model.sourcesText);
    c.Bind("status_text", &model.statusText);
    c.Bind("status_warn", &model.statusWarn);
    c.Bind("sel_name", &model.selName);
    c.Bind("sel_kind", &model.selKind);
    c.Bind("sel_desc", &model.selDesc);
    c.Bind("sel_action", &model.selAction);
    c.Bind("sel_can_alloc", &model.selCanAlloc);
    c.Bind("sel_can_remove", &model.selCanRemove);
    c.Bind("remove_cost_text", &model.removeCostText);
    c.Bind("full_respec_text", &model.fullRespecText);
    c.Bind("nodes", &model.nodes);
    c.Bind("edges", &model.edges);

    c.BindEventCallback("pt_close", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
    {
        Show(false);
    });
    c.BindEventCallback("pt_zoom_in", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
    {
        ZoomBy(1.25f);
    });
    c.BindEventCallback("pt_zoom_out", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
    {
        ZoomBy(0.80f);
    });
    c.BindEventCallback("pt_center", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
    {
        CenterOnClassStart();
        RebuildViewport();
    });
    c.BindEventCallback("pt_fit", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
    {
        m_CamX = 1000.0f;
        m_CamY = 1000.0f;
        m_Zoom = 0.16f;
        RebuildViewport();
    });
    c.BindEventCallback("pt_node_hover", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
    {
        if (!args.empty() && !m_Dragging)
            SelectNode(args[0].Get<int>());
    });
    c.BindEventCallback("pt_node_click", [this](Rml::DataModelHandle, Rml::Event& ev, const Rml::VariantList&)
    {
        // Hit-testing is done on the viewport so pan/zoom, dp scale and node size stay consistent.
        ev.StopPropagation();
    });
    c.BindEventCallback("pt_alloc_sel", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
    {
        if (m_SelectedId > 0)
            SendCommand("/arvore alocar " + std::to_string(m_SelectedId));
    });
    c.BindEventCallback("pt_remove_sel", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
    {
        if (m_SelectedId > 0)
            SendCommand("/arvore remover " + std::to_string(m_SelectedId));
    });
    c.BindEventCallback("pt_full_respec", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
    {
        SendCommand("/arvore respec");
    });
    c.BindEventCallback("pt_vp_down", [this](Rml::DataModelHandle, Rml::Event& ev, const Rml::VariantList&)
    {
        m_Dragging = true;
        m_DragMoved = false;
        m_DragStartX = ev.GetParameter<float>("mouse_x", 0.0f);
        m_DragStartY = ev.GetParameter<float>("mouse_y", 0.0f);
        m_DragCamX = m_CamX;
        m_DragCamY = m_CamY;
    });
    c.BindEventCallback("pt_vp_move", [this](Rml::DataModelHandle, Rml::Event& ev, const Rml::VariantList&)
    {
        if (!m_Dragging)
            return;
        const float mx = ev.GetParameter<float>("mouse_x", 0.0f);
        const float my = ev.GetParameter<float>("mouse_y", 0.0f);
        const float dx = mx - m_DragStartX;
        const float dy = my - m_DragStartY;
        if (std::fabs(dx) + std::fabs(dy) > 4.0f)
            m_DragMoved = true;
        if (m_DragMoved)
        {
            m_CamX = std::clamp(m_DragCamX - dx / m_Zoom, 0.0f, 2000.0f);
            m_CamY = std::clamp(m_DragCamY - dy / m_Zoom, 0.0f, 2000.0f);
            RebuildViewport();
        }
    });
    c.BindEventCallback("pt_vp_up", [this](Rml::DataModelHandle, Rml::Event& ev, const Rml::VariantList&)
    {
        const bool wasDrag = m_DragMoved;
        const bool wasDown = m_Dragging;
        m_Dragging = false;
        if (wasDown && !wasDrag)
        {
            const float mx = ev.GetParameter<float>("mouse_x", m_DragStartX);
            const float my = ev.GetParameter<float>("mouse_y", m_DragStartY);
            HandleViewportClick(mx, my);
        }
        m_DragMoved = false;
    });
    c.BindEventCallback("pt_vp_wheel", [this](Rml::DataModelHandle, Rml::Event& ev, const Rml::VariantList&)
    {
        const float delta = ev.GetParameter<float>("wheel_delta_y", 0.0f);
        if (delta < 0.0f) ZoomBy(1.18f);
        else if (delta > 0.0f) ZoomBy(0.85f);
    });
}

bool CMuForjaPassiveTreeWindow::UpdateMouseEvent()
{
    if (!IsVisible())
        return true;
    return !UI::RmlBridge::IsPointerOver(m_View.Document());
}

bool CMuForjaPassiveTreeWindow::UpdateKeyEvent()
{
    if (!IsVisible())
        return true;
    if (IsPress(VK_ESCAPE))
    {
        Show(false);
        return false;
    }
    return true;
}

bool CMuForjaPassiveTreeWindow::Update()
{
    if (IsVisible() && !m_View.IsBuilt())
    {
        m_View.Ensure();
        RebuildViewport();
    }
    SyncVisibility();
    ApplyPendingMessages();
    return true;
}

bool CMuForjaPassiveTreeWindow::Render()
{
    return true;
}

float CMuForjaPassiveTreeWindow::GetLayerDepth()
{
    return 10.6f;
}

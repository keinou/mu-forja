"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { STORE_PRODUCTS, formatBRL, type StoreProduct } from "@/lib/payments/catalog";

type Order = {
  id: string;
  productCode: string;
  productName: string;
  amountCents: number;
  status: "pending" | "paid" | "failed" | "canceled";
  createdAt: string;
  paidAt: string | null;
};

type StoreStatus = {
  products: StoreProduct[];
  providerMode: string;
  simulated: boolean;
  loggedIn: boolean;
  accountName?: string;
  isVip?: boolean;
  vipExpiresAt?: string | null;
  purchasedVaults?: number;
  maxWritableVaults?: number;
  orders?: Order[];
  error?: string;
};

type Checkout = { order: Order & { pixCode: string | null }; pixCode: string };

const BR_TZ = "America/Sao_Paulo";

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", { timeZone: BR_TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

const STATUS_LABEL: Record<Order["status"], string> = {
  pending: "Pendente",
  paid: "Pago",
  failed: "Falhou",
  canceled: "Cancelado",
};

export function VipStore({ initialLoggedIn }: { initialLoggedIn: boolean }) {
  const [status, setStatus] = useState<StoreStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [qrSvg, setQrSvg] = useState<string>("");
  const [modalError, setModalError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/store/status", { cache: "no-store", credentials: "same-origin" });
      const data = (await res.json()) as StoreStatus;
      if (!res.ok && !data.products) throw new Error("status");
      setStatus(data);
      setLoadError(data.error ?? null);
    } catch {
      setLoadError("Não foi possível carregar a loja agora. Recarregue a página.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!checkout?.pixCode) {
      setQrSvg("");
      return;
    }
    let alive = true;
    QRCode.toString(checkout.pixCode, { type: "svg", margin: 2, errorCorrectionLevel: "M", color: { dark: "#0b0d12", light: "#f6efe0" } })
      .then((svg) => {
        if (alive) setQrSvg(svg);
      })
      .catch(() => {
        if (alive) setQrSvg("");
      });
    return () => {
      alive = false;
    };
  }, [checkout]);

  useEffect(() => {
    if (!checkout) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !confirming) setCheckout(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [checkout, confirming]);

  const loggedIn = status ? status.loggedIn : initialLoggedIn;
  const simulated = status ? status.simulated : true;
  const isVip = Boolean(status?.isVip);
  const purchased = status?.purchasedVaults ?? 0;
  const activeVaults = status?.maxWritableVaults ?? 1 + purchased + (isVip ? 2 : 0);
  const products = status?.products?.length ? status.products : STORE_PRODUCTS;

  const buy = async (p: StoreProduct) => {
    setNotice(null);
    setBusy(p.code);
    try {
      const res = await fetch("/api/store/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ productCode: p.code }),
      });
      const data = (await res.json()) as Checkout & { message?: string };
      if (!res.ok) {
        setNotice(data.message ?? "Não foi possível iniciar a compra.");
        await load();
        return;
      }
      setSuccess(null);
      setModalError(null);
      setCopied(false);
      setCheckout(data);
      void load();
    } catch {
      setNotice("Não foi possível iniciar a compra. Tente novamente.");
    } finally {
      setBusy(null);
    }
  };

  const confirm = async () => {
    if (!checkout) return;
    setConfirming(true);
    setModalError(null);
    try {
      const res = await fetch("/api/store/simulate-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ orderId: checkout.order.id }),
      });
      const data = (await res.json()) as Partial<StoreStatus> & { message?: string; order?: Order; note?: string | null };
      if (!res.ok) {
        setModalError(data.message ?? "Não foi possível confirmar o pagamento.");
        return;
      }
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              isVip: data.isVip ?? prev.isVip,
              vipExpiresAt: data.vipExpiresAt ?? prev.vipExpiresAt,
              purchasedVaults: data.purchasedVaults ?? prev.purchasedVaults,
              maxWritableVaults: data.maxWritableVaults ?? prev.maxWritableVaults,
              orders: data.orders ?? prev.orders,
            }
          : prev,
      );
      const name = checkout.order.productName;
      setSuccess(
        checkout.order.productCode === "vip_30d"
          ? `Pagamento aprovado! ${name} ativado${data.vipExpiresAt ? ` até ${fmtDateTime(data.vipExpiresAt)} (horário de Brasília)` : ""}.`
          : `Pagamento aprovado! ${name} liberado na sua conta.`,
      );
      void load();
    } catch {
      setModalError("Não foi possível confirmar o pagamento. Tente novamente.");
    } finally {
      setConfirming(false);
    }
  };

  const copyPix = async () => {
    if (!checkout?.pixCode) return;
    try {
      await navigator.clipboard.writeText(checkout.pixCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const cardState = (p: StoreProduct): { label: string; disabled: boolean; owned: boolean } => {
    if (!loggedIn) return { label: "Entrar para comprar", disabled: false, owned: false };
    if (p.code === "extra_vault_1" && purchased >= 1) return { label: "Adquirido", disabled: true, owned: true };
    if (p.code === "extra_vault_2" && purchased >= 2) return { label: "Adquirido", disabled: true, owned: true };
    if (p.code === "extra_vault_2" && purchased < 1) return { label: "Requer Baú Extra #1", disabled: true, owned: false };
    if (p.code === "vip_30d") return { label: isVip ? "Renovar +30 dias · R$ 10" : "Comprar VIP · R$ 10", disabled: false, owned: false };
    return { label: `Comprar · ${formatBRL(p.amountCents)}`, disabled: false, owned: false };
  };

  const orders = useMemo(() => status?.orders ?? [], [status]);

  return (
    <div className="vip-store">
      <div className="panel panel-ornate store-banner">
        <div className="store-banner-main">
          <span className="eyebrow">Loja · VIP e Baús Extras</span>
          {loggedIn ? (
            <>
              <h2 className="block-title" style={{ marginTop: 8 }}>
                Conta <span className="gold-text">{status?.accountName ?? ""}</span>{" "}
                <span className={"vip-badge lg vip-" + (isVip ? 1 : 0)}>{isVip ? "VIP Ativo" : "Conta Free"}</span>
              </h2>
              <div className="store-stats">
                <div className="store-stat">
                  <span>VIP</span>
                  <strong>{isVip ? (status?.vipExpiresAt ? `até ${fmtDateTime(status.vipExpiresAt)}` : "ativo") : "inativo"}</strong>
                </div>
                <div className="store-stat">
                  <span>Baús permanentes comprados</span>
                  <strong>{purchased}/2</strong>
                </div>
                <div className="store-stat">
                  <span>Baús ativos agora</span>
                  <strong>{activeVaults}/5</strong>
                </div>
              </div>
              <p className="store-hint">Horários no fuso de Brasília. Renovar o VIP antes de expirar soma +30 dias sem perder o tempo restante.</p>
            </>
          ) : (
            <>
              <h2 className="block-title" style={{ marginTop: 8 }}>Entre para comprar VIP e Baús Extras</h2>
              <p className="store-hint">Use o mesmo login e senha do jogo. A compra é ativada automaticamente na sua conta.</p>
              <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
                <Link href="/login?next=/vip" className="btn btn-gold">Entrar na minha conta</Link>
                <Link href="/register" className="btn btn-ghost">Criar conta</Link>
              </div>
            </>
          )}
        </div>
        {simulated ? <span className="store-test-badge">Modo Teste / PIX Simulado</span> : null}
      </div>

      {loadError ? <div className="session-banner muted" style={{ marginTop: 12 }}>{loadError}</div> : null}
      {notice ? <div className="store-notice" role="alert">{notice}</div> : null}

      <div className="grid-3 store-grid">
        {products.map((p) => {
          const st = cardState(p);
          return (
            <div key={p.code} className={"panel store-card" + (p.kind === "vip" ? " store-card-vip" : "") + (st.owned ? " store-card-owned" : "")}>
              <div className="store-card-head">
                <span className="store-card-icon" aria-hidden="true">{p.kind === "vip" ? "♛" : "▣"}</span>
                <span className="store-card-kind">{p.oneTime ? "Pagamento único" : "30 dias"}</span>
              </div>
              <h3>{p.name}</h3>
              <div className="store-price">
                {formatBRL(p.amountCents)}
                <small>{p.oneTime ? " · único" : " · 30 dias"}</small>
              </div>
              <p className="store-tagline">{p.tagline}</p>
              <ul className="store-perks">
                {p.perks.map((perk) => (
                  <li key={perk}>{perk}</li>
                ))}
              </ul>
              {loggedIn ? (
                <button type="button" className={"btn " + (st.disabled ? "btn-ghost" : "btn-gold")} disabled={st.disabled || busy !== null} onClick={() => buy(p)}>
                  {busy === p.code ? "Gerando PIX..." : st.label}
                </button>
              ) : (
                <Link href="/login?next=/vip" className="btn btn-ghost">{st.label}</Link>
              )}
            </div>
          );
        })}
      </div>

      {loggedIn ? (
        <div className="panel store-orders">
          <div className="panel-title">
            <h3 className="block-title">Meus Pedidos</h3>
            <span className="store-hint">Últimos 10 · horário de Brasília</span>
          </div>
          {orders.length === 0 ? (
            <p className="store-hint" style={{ margin: 0 }}>Você ainda não fez nenhum pedido.</p>
          ) : (
            <div className="table-wrap">
              <table className="store-table">
                <thead>
                  <tr>
                    <th>Produto</th>
                    <th>Valor</th>
                    <th>Status</th>
                    <th>Data</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td>{o.productName}</td>
                      <td>{formatBRL(o.amountCents)}</td>
                      <td><span className={"order-badge order-" + o.status}>{STATUS_LABEL[o.status]}</span></td>
                      <td>{fmtDateTime(o.paidAt ?? o.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {checkout ? (
        <div className="store-modal-backdrop" role="presentation" onClick={() => !confirming && setCheckout(null)}>
          <div className="panel panel-ornate store-modal" role="dialog" aria-modal="true" aria-labelledby="pix-title" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="store-modal-close" aria-label="Fechar" onClick={() => setCheckout(null)} disabled={confirming}>×</button>
            {success ? (
              <div className="store-success">
                <div className="store-success-icon" aria-hidden="true">✓</div>
                <h3 id="pix-title">Pagamento confirmado</h3>
                <p>{success}</p>
                <button type="button" className="btn btn-gold" onClick={() => setCheckout(null)}>Fechar</button>
              </div>
            ) : (
              <>
                <span className="eyebrow">Pagamento via PIX{simulated ? " · Modo Teste" : ""}</span>
                <h3 id="pix-title" style={{ margin: "6px 0 2px" }}>{checkout.order.productName}</h3>
                <div className="store-price" style={{ marginBottom: 12 }}>{formatBRL(checkout.order.amountCents)}</div>
                <div className="store-qr" aria-label="QR Code PIX">
                  {qrSvg ? <div dangerouslySetInnerHTML={{ __html: qrSvg }} /> : <span>Gerando QR Code...</span>}
                </div>
                <label className="store-hint" htmlFor="pix-copia">PIX copia e cola</label>
                <div className="store-pix-row">
                  <input id="pix-copia" readOnly value={checkout.pixCode} onFocus={(e) => e.currentTarget.select()} />
                  <button type="button" className="btn btn-ghost btn-sm" onClick={copyPix}>{copied ? "Copiado!" : "Copiar"}</button>
                </div>
                {simulated ? (
                  <p className="store-hint" style={{ marginTop: 10 }}>
                    Este QR Code é simulado e não gera cobrança real. Use o botão abaixo para aprovar o pagamento de teste.
                  </p>
                ) : null}
                {modalError ? <div className="store-notice" role="alert">{modalError}</div> : null}
                {simulated ? (
                  <button type="button" className="btn btn-gold btn-lg store-confirm" onClick={confirm} disabled={confirming}>
                    {confirming ? "Confirmando..." : "Simular Pagamento Aprovado (Teste)"}
                  </button>
                ) : (
                  <p className="store-hint">Aguardando a confirmação do pagamento pelo banco...</p>
                )}
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export type ProductCode = "vip_30d" | "extra_vault_1" | "extra_vault_2";

export type StoreProduct = {
  code: ProductCode;
  name: string;
  shortName: string;
  amountCents: number;
  currency: "BRL";
  kind: "vip" | "vault";
  oneTime: boolean;
  tagline: string;
  perks: string[];
};

export const STORE_PRODUCTS: StoreProduct[] = [
  {
    code: "vip_30d",
    name: "VIP Mensal (30 dias)",
    shortName: "VIP Mensal",
    amountCents: 1000,
    currency: "BRL",
    kind: "vip",
    oneTime: false,
    tagline: "30 dias de VIP · renovação soma +30 dias",
    perks: [
      "+25% EXP e Master EXP",
      "-25% de Zen no /reset",
      "+2 baús extras, com modo somente retirada ao expirar",
      "+10% na Chaos Machine e em Joias",
      "3 Dungeons por dia",
    ],
  },
  {
    code: "extra_vault_1",
    name: "Baú Extra Permanente #1",
    shortName: "Baú Extra #1",
    amountCents: 1000,
    currency: "BRL",
    kind: "vault",
    oneTime: true,
    tagline: "Pagamento único · +1 baú permanente na conta",
    perks: ["+1 baú permanente na conta", "Fica com você mesmo sem VIP", "Pagamento único, sem mensalidade"],
  },
  {
    code: "extra_vault_2",
    name: "Baú Extra Permanente #2",
    shortName: "Baú Extra #2",
    amountCents: 1000,
    currency: "BRL",
    kind: "vault",
    oneTime: true,
    tagline: "Pagamento único · +1 baú permanente · até 5 baús com VIP",
    perks: ["+1 baú permanente na conta", "Até 5 baús no total com VIP ativo", "Requer o Baú Extra Permanente #1"],
  },
];

export function findProduct(code: unknown): StoreProduct | null {
  if (typeof code !== "string") return null;
  return STORE_PRODUCTS.find((p) => p.code === code) ?? null;
}

export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Motivo (PT-BR) pelo qual o produto não pode ser comprado agora, ou null se pode. */
export function purchaseBlockReason(code: ProductCode, purchasedVaults: number): string | null {
  if (code === "extra_vault_1" && purchasedVaults >= 1) return "Você já possui o Baú Extra Permanente #1.";
  if (code === "extra_vault_2" && purchasedVaults >= 2) return "Você já possui o Baú Extra Permanente #2.";
  if (code === "extra_vault_2" && purchasedVaults < 1) return "O Baú Extra Permanente #2 requer o Baú Extra Permanente #1. Compre o #1 primeiro.";
  return null;
}

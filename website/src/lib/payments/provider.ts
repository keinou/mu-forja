import { randomBytes } from "crypto";

export type PixChargeInput = {
  orderId: string;
  amountCents: number;
  description: string;
};

export type PixCharge = {
  provider: string;
  providerRef: string;
  pixCode: string;
  expiresAt: string | null;
};

/** Interface comum para qualquer gateway PIX (simulado, Mercado Pago, AbacatePay, Asaas...). */
export interface PaymentProvider {
  readonly name: string;
  readonly simulated: boolean;
  createPixCharge(input: PixChargeInput): Promise<PixCharge>;
}

function tlv(id: string, value: string): string {
  return id + String(value.length).padStart(2, "0") + value;
}

/** CRC16-CCITT (0xFFFF, polinômio 0x1021) exigido pelo padrão BR Code do PIX. */
export function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function ascii(text: string, max: number): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 ]/g, "")
    .slice(0, max);
}

/** Monta um BR Code (PIX copia-e-cola) no formato EMV, apenas para exibição em modo teste. */
export function buildSimulatedPixCode(input: { amountCents: number; txid: string; merchantName?: string; city?: string }): string {
  const merchant = tlv(
    "26",
    tlv("00", "br.gov.bcb.pix") + tlv("01", "teste@muforja.local") + tlv("02", "MODO TESTE - SEM VALOR"),
  );
  const txid = input.txid.replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
  const body =
    tlv("00", "01") +
    merchant +
    tlv("52", "0000") +
    tlv("53", "986") +
    tlv("54", (input.amountCents / 100).toFixed(2)) +
    tlv("58", "BR") +
    tlv("59", ascii(input.merchantName ?? "MU FORJA TESTE", 25)) +
    tlv("60", ascii(input.city ?? "SAO PAULO", 15)) +
    tlv("62", tlv("05", txid)) +
    "6304";
  return body + crc16(body);
}

/** Provedor de teste: gera um PIX copia-e-cola com aparência real, sem chamar nenhuma API externa. */
export class SimulatedPixProvider implements PaymentProvider {
  readonly name = "simulated";
  readonly simulated = true;

  async createPixCharge(input: PixChargeInput): Promise<PixCharge> {
    const providerRef = "sim_" + randomBytes(8).toString("hex");
    const pixCode = buildSimulatedPixCode({
      amountCents: input.amountCents,
      txid: input.orderId.replace(/-/g, ""),
    });
    return { provider: this.name, providerRef, pixCode, expiresAt: null };
  }
}

export function providerMode(): string {
  return (process.env.PAYMENT_PROVIDER || "simulated").trim().toLowerCase();
}

/**
 * Resolve o provedor configurado em PAYMENT_PROVIDER.
 * Para plugar Mercado Pago / AbacatePay / Asaas: implemente PaymentProvider em um novo arquivo
 * e retorne a instância aqui conforme o nome configurado.
 */
export function getPaymentProvider(): PaymentProvider {
  const mode = providerMode();
  switch (mode) {
    case "simulated":
      return new SimulatedPixProvider();
    // case "mercadopago": return new MercadoPagoProvider();
    // case "abacatepay": return new AbacatePayProvider();
    // case "asaas": return new AsaasProvider();
    default:
      throw new Error(`Provedor de pagamento não configurado: ${mode}`);
  }
}

import { prisma } from "@/lib/prisma"
import { logger } from "@/lib/logger"

export class TelrNotConfiguredError extends Error {
  constructor() {
    super("Telr not configured")
    this.name = "TelrNotConfiguredError"
  }
}

interface TelrConfig {
  storeId: string
  authKey: string
  testMode: boolean
}

async function getConfig(): Promise<TelrConfig> {
  const settings = await prisma.systemSetting.findMany({
    where: { key: { in: ["telr_store_id", "telr_auth_key", "telr_test_mode"] } },
  })
  const map = Object.fromEntries(settings.map((s) => [s.key, s.value]))
  if (!map.telr_store_id || !map.telr_auth_key) {
    throw new TelrNotConfiguredError()
  }
  return {
    storeId: map.telr_store_id,
    authKey: map.telr_auth_key,
    testMode: map.telr_test_mode !== "false",
  }
}

export interface CreateOrderOpts {
  cartId: string
  amount: string
  currency?: string
  description: string
  customerEmail: string
  customerRef?: string
  returnUrl: string
  declinedUrl: string
  cancelledUrl: string
}

export async function createOrder(opts: CreateOrderOpts) {
  const cfg = await getConfig()
  const body = {
    method: "create",
    store: parseInt(cfg.storeId),
    authkey: cfg.authKey,
    framed: 0,
    order: {
      cartId: opts.cartId,
      description: opts.description,
      test: cfg.testMode ? 1 : 0,
      amount: opts.amount,
      currency: opts.currency ?? "SAR",
    },
    customer: {
      ref: opts.customerRef,
      email: opts.customerEmail,
    },
    return: {
      authorised: opts.returnUrl,
      declined: opts.declinedUrl,
      cancelled: opts.cancelledUrl,
    },
  }

  const res = await fetch("https://secure.telr.com/gateway/order.json", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (data.error) {
    logger.error("Telr create order failed", { error: data.error })
    throw new Error(data.error.message ?? "Telr error")
  }
  return data as { method: string; order: { ref: string; url: string } }
}

export async function checkOrderStatus(orderRef: string) {
  const cfg = await getConfig()
  const body = {
    method: "check",
    store: parseInt(cfg.storeId),
    authkey: cfg.authKey,
    order: { ref: orderRef },
  }
  const res = await fetch("https://secure.telr.com/gateway/order.json", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  return res.json()
}

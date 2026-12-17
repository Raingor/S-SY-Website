# Planner deposit payment contract (candidate)

This candidate adds Website-side deposit orders for the planner service. It uses the currently saved `settings.serviceFlowFees` as the authority for the four deposit amounts, stores the amount and terms snapshot on each order, and requires explicit confirmation of the current `quoteVersion` before creating a new intent.

## Website endpoints

All requests below use the existing Mini Program bearer session. The user must be logged in and have a server-verified phone binding. The server resolves the user and `openid`; clients must not submit buyer identity, amount, merchant, or app identifiers.

- `GET /api/miniprogram/planner-deposits/config` returns `enabled`, `quoteVersion`, `currency: "CNY"`, `amountUnit: "fen"`, terms, and four tier records.
- `POST /api/miniprogram/planner-deposits/orders` creates or recovers an order. Send `Idempotency-Key: <stable UUID>` and JSON `{ "tierId": "tier-2-5d", "quoteVersion": "<from config>", "intentId": "<new UUID for this explicit payment intent>" }`.
- `GET /api/miniprogram/planner-deposits/orders?page=1&pageSize=10` returns `{ items, total, page, pageSize, hasMore }`, scoped to the buyer.
- `GET /api/miniprogram/planner-deposits/orders/:id` returns `{ order, paymentState }`, scoped to the buyer. A pending order may be reconciled through the provider query before the result is returned.

The tier IDs are `tier-1d`, `tier-2-5d`, `tier-6-9d`, and `tier-10d-plus`. The first published defaults are ¥168, ¥368, ¥568, and ¥668. Responses express these as 16,800, 36,800, 56,800, and 66,800 fen. The persisted quote snapshot tracks the server's configured service-flow fees. The deposit is not the total service price, is non-refundable, offsets the full later service fee, and starts service only after server-side payment confirmation.

The first successful prepay response is HTTP 201 and includes `{ order, payment: { timeStamp, nonceStr, package, signType: "RSA", paySign }, paymentState: "pending" }`. A safely restored active order returns HTTP 200 with `idempotent: true`; cross-device active-tier recovery also marks `recovered: true` and returns the original `orderNo`. Frontends should query the restored order and must not automatically invoke the payment sheet from an HTTP 200 recovery response. The client only reads order status; it cannot submit payment outcomes, cancel a provider transaction, or invoke query reconciliation directly.

Statuses: `pending_payment`, `paid`, `closed`, `payment_failed`, `review_required`; service: `not_started`, `ready`, `in_progress`, `delivered`; fulfillment: `not_started`, `queued`, `in_progress`, `delivered`, `blocked`; offset: `not_created`, `available`, `applied`. `available` means the verified deposit is ready to be offset, while `applied` means an operator recorded a corresponding service-fee reference. Admin endpoint `GET /api/admin/planner-deposit-orders` lists orders; `GET /api/admin/planner-deposit-orders/:id` reads details; `PATCH` updates fulfillment notes/status or marks an offset applied with a required reference. Each manual change is audited, and duplicate offset application returns 409.

A new payment intent uses new UUIDs. Before contacting WeChat, the server persists the order number, immutable quote snapshot, and hashes of both IDs. Repeating a request with the same IDs returns the original order. A new key/intent on the same buyer and same tier binds to an existing active unresolved order. A stale quote with an unresolved old-price order returns `409 PLANNER_PAYMENT_UNRESOLVED` and `details.order`; it does not allow a replacement order until the provider confirms closure. An expired local timestamp alone does not release the tier; the server asks the provider to close and then confirms the resulting transaction state. A paid order is not downgraded by late non-success notifications. A later explicitly confirmed intent may create a new order after a prior intent is paid.

Errors use `{ code, error, details? }`: `MINIPROGRAM_LOGIN_REQUIRED` (401), `PHONE_BIND_REQUIRED` (403), `PLANNER_ORDER_NOT_FOUND` (404), `PLANNER_QUOTE_CHANGED` and `PLANNER_PAYMENT_UNRESOLVED` (409), `PLANNER_IDEMPOTENCY_CONFLICT` (409), `PLANNER_TIER_INVALID` (422), `PLANNER_DEPOSIT_UNAVAILABLE` (503), provider prepay failures (502), and `PLANNER_PAYMENT_MISMATCH` (400). A client cancellation or network timeout is not treated as payment success; unresolved payment remains pending and is reconciled server-side.

## Isolated HTTP test

`npm run test:planner-deposit` launches a temporary Website JSON store and a local WeChat API mock, creates throwaway signing keys, and removes the temporary files at exit. It does not call the production WeChat host. The mock covers prepay, status query, signed/encrypted callbacks, close-after-expiry, duplicate/conflicting notifications, and buyer-scoped recovery. It also runs a production-mode negative check proving the test-mode switch does not enable payment. This is an automated fixture, not evidence that a merchant account or production credentials are ready.

A separate minimal HTTP fixture lives at `scripts/helpers/planner-fixture-server.cjs`; it was run once on `127.0.0.1:48871` under one-time owner authorization, and stopped immediately after health/config checks. That helper returns `enabled:false`, always returns `payment:null`, stores orders in memory only, and has no successful-payment route, WeChat notification handler, provider query, or persistence. The port is not currently listening. Do not start this helper without fresh authorization for its exact command and port.

## Readiness boundary

The repository contains existing WeChat Pay v3 signing, JSAPI prepay, query, notification signature verification, and AES-GCM decryption code. This candidate adds the planner-specific order mapping and lifecycle. No production merchant/app binding, business scope, settlement readiness, real prepay, real notification, or live manual delivery workflow has been verified in this task. Keep `SY_PLANNER_DEPOSIT_ENABLED` off until the owner separately confirms the approved production scope, merchant binding/settlement, production notification URL and operational delivery/offset policy. The existing product payment switch remains independent.

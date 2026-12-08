// unlockCard.js — the "Unlock Full" card (ADR-0002, plan task A5).
//
// Opened by every gate point (a locked control, key or tab), by the footer
// chip, and at boot when a ?licence= key failed. The pure parts (copy,
// statusFor, activate) are unit-tested in Node; the DOM parts build the card
// lazily on first open and never run without a document.
import { tier, GATE_LABELS, CHECKOUT } from "./tier.js";
import { refreshEntitled } from "./licence.js";
import { isolateTyping } from "./textField.js";
import * as appMode from "./appMode.js";

export const UNLOCK_COPY = Object.freeze({
  title: "Unlock Full",
  price: "฿349 one-time in Thailand · US$9.99 elsewhere",
  bullets: Object.freeze([
    "Full country tour (28 stops)",
    "Sky Guardian PILOT and ACE tiers",
    "Realistic flight model and gamepad",
    "Daylight, NVG and Amber themes",
    "Traffic-heat recorder and your own live-traffic feed",
    "Airspace data refreshes for 12 months",
  ]),
  buyTh: "Buy in Thailand (PromptPay)",
  buyIntl: "Buy internationally (card)",
  haveKey: "Already have a key?",
  placeholder: "Paste your licence key (TAS1.…)",
  activate: "Activate",
  notNow: "Not now (Esc)",
  done: "Done (Esc)",
  accepted: "Key accepted — Full unlocked",
  acceptedEnded: (ymd) => `Key accepted — data refresh ended ${ymd}`,
  invalid: "That key is not valid",
  unsupported: "This browser can't check licence keys — update it, or open the app over https",
  reason: (label) => `${label} is part of Full.`,
});

/** Status line for an unlock result. Expiry only changes the wording. */
export function statusFor(result, now = Date.now()) {
  if (!result?.ok) return result?.reason === "unsupported" ? UNLOCK_COPY.unsupported : UNLOCK_COPY.invalid;
  const p = result.payload;
  return refreshEntitled(p, now) ? UNLOCK_COPY.accepted : UNLOCK_COPY.acceptedEnded(p?.exp ?? "?");
}

/**
 * Run a paste through `unlock` exactly as typed (licence.js strips the
 * whitespace) and return the result with its status line. Never throws.
 */
export async function activate(text, { unlock = (k) => tier.unlock(k), now = Date.now() } = {}) {
  let result;
  try { result = await unlock(text); } catch { result = { ok: false, reason: "signature" }; }
  return { result, status: statusFor(result, now) };
}

// ── DOM ─────────────────────────────────────────────────────────────────────

let _card = null;
let _els = null;
let _wired = false;

function _el(tag, { cls, id, text, attrs } = {}) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (id) n.id = id;
  if (text !== undefined) n.textContent = text;
  for (const [k, v] of Object.entries(attrs ?? {})) n.setAttribute(k, v);
  return n;
}

function _build() {
  const overlay = _el("div", { id: "unlockCard", attrs: { role: "dialog", "aria-modal": "true", "aria-labelledby": "unlockTitle", hidden: "" } });
  const card = _el("div", { cls: "gc-card uc-card" });
  const title = _el("div", { cls: "gc-title", id: "unlockTitle", text: UNLOCK_COPY.title });
  const reason = _el("div", { cls: "uc-reason", id: "unlockReason", attrs: { hidden: "" } });
  const price = _el("div", { cls: "uc-price", id: "unlockPrice", text: UNLOCK_COPY.price });
  const list = _el("ul", { cls: "gc-body uc-list" });
  for (const b of UNLOCK_COPY.bullets) list.appendChild(_el("li", { text: b }));

  const buy = _el("div", { cls: "gc-btns uc-buy", id: "unlockBuyRow" });
  const buyTh = _el("a", { cls: "gc-btn-primary", id: "unlockBuyTh", text: UNLOCK_COPY.buyTh, attrs: { href: CHECKOUT.th, target: "_blank", rel: "noopener" } });
  const buyIntl = _el("a", { cls: "gc-btn-primary", id: "unlockBuyIntl", text: UNLOCK_COPY.buyIntl, attrs: { href: CHECKOUT.intl, target: "_blank", rel: "noopener" } });
  buy.append(buyTh, buyIntl);

  const paste = _el("label", { cls: "uc-paste", id: "unlockPasteRow", text: UNLOCK_COPY.haveKey });
  const key = _el("textarea", { id: "unlockKey", attrs: { rows: "3", spellcheck: "false", placeholder: UNLOCK_COPY.placeholder, autocomplete: "off" } });
  paste.appendChild(key);
  isolateTyping(key);

  const status = _el("div", { cls: "uc-status", id: "unlockStatus", attrs: { role: "status", "aria-live": "polite" } });

  const btns = _el("div", { cls: "gc-btns" });
  const closeBtn = _el("button", { cls: "gc-btn-secondary", id: "unlockCloseBtn", text: UNLOCK_COPY.notNow, attrs: { type: "button" } });
  const activateBtn = _el("button", { cls: "gc-btn-primary", id: "unlockActivateBtn", text: UNLOCK_COPY.activate, attrs: { type: "button" } });
  btns.append(closeBtn, activateBtn);

  card.append(title, reason, price, list, buy, paste, btns, status);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  closeBtn.addEventListener("click", () => closeUnlockCard());
  activateBtn.addEventListener("click", () => void _activateFromCard());
  // Clicking the dimmed backdrop (not the card) closes, like a cancel.
  overlay.addEventListener("click", (e) => { if (e.target === overlay) closeUnlockCard(); });

  _els = { reason, price, list, buy, paste, key, status, closeBtn, activateBtn };
  return overlay;
}

function _wireOnce() {
  if (_wired) return;
  _wired = true;
  // A wave must never have this card over it: close on entry, refuse while in one.
  appMode.onChange((_prev, next) => { if (next.mode === "game" && next.detail === "wave") closeUnlockCard(); });
}

function _showUnlocked(status) {
  _els.status.textContent = status;
  _els.status.classList.remove("is-error");
  _els.buy.hidden = true;
  _els.paste.hidden = true;
  _els.reason.hidden = true;
  _els.activateBtn.hidden = true;
  _els.closeBtn.textContent = UNLOCK_COPY.done;
  _els.closeBtn.focus();
}

async function _activateFromCard() {
  if (!_els) return;
  _els.activateBtn.disabled = true;
  const { result, status } = await activate(_els.key.value);
  _els.activateBtn.disabled = false;
  if (result.ok) {
    _showUnlocked(status);
  } else {
    _els.status.textContent = status;
    _els.status.classList.add("is-error");
    _els.key.focus();
  }
}

export function isUnlockCardOpen() {
  return !!_card && !_card.hasAttribute("hidden");
}

/**
 * Show the card. `reason` is a GATED id (mapped to its label) or free text
 * naming the locked feature; `status` pre-fills the status line (boot path
 * for a bad ?licence= key). Returns false when refused (no DOM, or a wave
 * is running) so callers can fall back to a toast.
 */
export function openUnlockCard(reason, { status = "" } = {}) {
  if (typeof document === "undefined") return false;
  const { mode, detail } = appMode.get();
  if (mode === "game" && detail === "wave") return false;
  if (!_card) _card = _build();
  _wireOnce();
  const label = GATE_LABELS[reason] ?? reason;
  _els.reason.textContent = label ? UNLOCK_COPY.reason(label) : "";
  _els.reason.hidden = !label;
  if (tier.isFull()) {
    _showUnlocked(statusFor({ ok: true, payload: tier.payload }));
  } else {
    _els.buy.hidden = false;
    _els.paste.hidden = false;
    _els.activateBtn.hidden = false;
    _els.closeBtn.textContent = UNLOCK_COPY.notNow;
    _els.status.textContent = status;
    _els.status.classList.toggle("is-error", status === UNLOCK_COPY.invalid || status === UNLOCK_COPY.unsupported);
    _els.key.value = "";
  }
  _card.removeAttribute("hidden");
  if (!tier.isFull()) _els.key.focus();
  return true;
}

export function closeUnlockCard() {
  if (!_card) return;
  _card.setAttribute("hidden", "");
  if (_els) { _els.key.value = ""; }
}

/**
 * Re-render lock state on every `[data-gated]` control: `.is-locked` while
 * its feature is gated. `.badge-full` children show only while locked (CSS).
 */
export function refreshGateBadges(root = globalThis.document) {
  if (!root?.querySelectorAll) return;
  for (const el of root.querySelectorAll("[data-gated]")) {
    el.classList.toggle("is-locked", tier.gated(el.dataset.gated));
  }
}

/** Create a "Full" badge element for a gated control. */
export function makeFullBadge() {
  return _el("span", { cls: "badge-full", text: "Full", attrs: { "aria-label": "Full tier" } });
}

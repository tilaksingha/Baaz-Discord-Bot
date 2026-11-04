// UPI payments helper (ported from Payment Og: generate.js / buy.js manual flow).
// UPI is INR-only. Builds a upi://pay intent URL + a scannable QR PNG buffer.
// No provider keys needed — merchant UPI ID comes from .env (PAY_UPI_ID).

const QRCode = require("qrcode");

const MAX_AMOUNT = 100000;

const UPI_ID_RE = /^[\w.\-]{2,64}@[a-zA-Z][\w.\-]{1,64}$/;

function buildUpiUrl({ upiId, name, amount, note }) {
    if (!UPI_ID_RE.test(String(upiId || ""))) throw new Error("bad-upi-id");
    // NOTE: pa= keeps the raw @ — UPI apps expect it unencoded.
    let url = `upi://pay?pa=${upiId}&pn=${encodeURIComponent(name || "Baaz")}&cu=INR`;
    if (amount !== undefined && amount !== null && amount !== "") {
        url += `&am=${Number(amount).toFixed(2)}`;
    }
    if (note) url += `&tn=${encodeURIComponent(String(note).slice(0, 80))}`;
    return url;
}

async function qrBuffer(text) {
    return QRCode.toBuffer(text, { type: "png", width: 512, margin: 1 });
}

function parseAmount(raw) {
    const n = Number(String(raw ?? "").trim());
    if (!Number.isFinite(n) || n <= 0) return { error: "Amount must be a number above 0." };
    if (n > MAX_AMOUNT) return { error: `Amount must be under ₹${MAX_AMOUNT.toLocaleString("en-IN")}.` };
    return { amount: Math.round(n * 100) / 100 };
}

module.exports = { buildUpiUrl, qrBuffer, parseAmount, MAX_AMOUNT, UPI_ID_RE };

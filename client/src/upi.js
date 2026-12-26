import { api } from "./api.js";

// Pay dues with a UPI app. The app opens the phone's UPI apps with the society's UPI ID and the amount.
// The app cannot see whether the payment went through: the RWA office marks the due paid and issues the receipt.
const enc = encodeURIComponent;
export function upiLink({ upiId, payee, amount, note, ref }) {
  return `upi://pay?pa=${enc(upiId)}&pn=${enc(payee)}&am=${enc(Number(amount).toFixed(2))}&cu=INR&tn=${enc(note)}&tr=${enc(ref)}`;
}
// items: the dues being paid (each with id, flat, amount, month). Returns an error message, or "" when the app was opened.
export async function startPayment(items) {
  const unpaid = items.filter(d => d.status !== "Paid" && Number(d.amount) > 0);
  if (unpaid.length === 0) return "There is nothing to pay.";
  const info = await api.paymentInfo();
  if (!info.upiId) return "Payment is not set up yet. Ask the RWA office to add the society's UPI ID.";
  const amount = unpaid.reduce((t, d) => t + Number(d.amount), 0);
  const months = [...new Set(unpaid.map(d => d.month).filter(Boolean))].join(", ");
  const note = `RWA maintenance ${unpaid[0].flat}${months ? ` ${months}` : ""}`.slice(0, 80);
  const ref = unpaid.length === 1 ? unpaid[0].id : `RWA${Date.now()}`;
  window.location.href = upiLink({ upiId: info.upiId, payee: info.payee || "Society", amount, note, ref });
  return "";
}

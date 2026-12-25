// Single source of truth for landing copy that is also used for structured data (FAQPage).
export const SITE_URL = "https://rwasewa.gritias.com";

export const FAQS = [
  {
    q: "What is RWA software?",
    a: "RWA software is an application that helps a Resident Welfare Association (RWA) run its daily work digitally: maintenance dues, receipts, complaints, notices, the flat registry and visitors. RWA Sewa does this in one place, instead of registers and group chats.",
  },
  {
    q: "Can an RWA in Delhi use RWA Sewa to collect maintenance dues and issue receipts?",
    a: "Yes. The dues ledger records each flat's monthly dues, marks them paid and issues a numbered receipt that can be printed or saved as PDF. Online payment links and automatic reminders are on the roadmap.",
  },
  {
    q: "Is residents' phone number safe?",
    a: "Full phone numbers are never returned by the API or shown in the app. Only the last two digits are visible, for example ••••••••42.",
  },
  {
    q: "Is there a live demo I can try?",
    a: "Yes. The demo uses sample data for a fictional society, and it shows what each role sees: the committee, an owner, a tenant, a service provider and a guard. Each role sees only its own part.",
  },
  {
    q: "Does it work on a mobile phone?",
    a: "Yes. RWA Sewa runs in any mobile browser, so nobody has to install an app.",
  },
  {
    q: "Which features are live today and what is next?",
    a: "Live today: sign up with Google, verified member badges, sign-in with role-based access, dues and receipts, flat registry with vacancy status, complaints with photo and GPS, notice board, services, gate visitors, suggestion box, guard duty check-ins and a prepaid meter wallet demo. Sign-in with five roles is live: committee, flat owner, tenant, service provider, and guard. Each sees only their part. Next: flat manager and property dealer roles, UPI payment links, reminders over WhatsApp and SMS, complaint assignment to vendors, and owner and tenant consoles.",
  },
];

import { useEffect, useRef } from "react";
import { sitePath } from "../paths.js";
import { Activity, ArrowLeft, ArrowRight, ArrowUpRight, Bell, BellRing, BrushCleaning, Building2, CalendarDays, Camera, Check, ChevronDown, ChevronRight, CircleAlert, CircleCheck, CircleHelp, CirclePlus, Clock3, Copy, CreditCard, Download, Droplets, ExternalLink, Globe, HandHeart, House, Info, LoaderCircle, LocateFixed, LogIn, LogOut, Mail, MapPin, Megaphone, Menu, MoreHorizontal, PaintRoller, Phone, ReceiptText, Search, Settings2, ShieldCheck, SlidersHorizontal, Smartphone, Snowflake, Sparkles, Star, Stethoscope, Sun, UserRoundPlus, UsersRound, WalletCards, Wrench, X, Zap } from "lucide-react";

const ICONS = { activity: Activity, back: ArrowLeft, arrow: ArrowRight, arrowUp: ArrowUpRight, bell: Bell, bellRing: BellRing, cleaning: BrushCleaning, society: Building2, calendar: CalendarDays, camera: Camera, check: Check, chevronDown: ChevronDown, chevronRight: ChevronRight, alert: CircleAlert, success: CircleCheck, help: CircleHelp, plus: CirclePlus, clock: Clock3, copy: Copy, card: CreditCard, download: Download, water: Droplets, plumber: Droplets, external: ExternalLink, globe: Globe, heart: HandHeart, home: House, info: Info, loading: LoaderCircle, location: LocateFixed, login: LogIn, logout: LogOut, mail: Mail, map: MapPin, notice: Megaphone, menu: Menu, more: MoreHorizontal, painter: PaintRoller, phone: Phone, receipt: ReceiptText, search: Search, settings: Settings2, security: ShieldCheck, filters: SlidersHorizontal, mobile: Smartphone, ac: Snowflake, sparkles: Sparkles, star: Star, doctor: Stethoscope, sun: Sun, visitors: UserRoundPlus, users: UsersRound, dues: WalletCards, complaints: Wrench, services: Wrench, close: X, electrician: Zap, meeting: CalendarDays };

export function Icon({ name, size = 20, strokeWidth = 1.8, ...rest }) {
  const Component = ICONS[name] || ICONS.info;
  return <Component size={size} strokeWidth={strokeWidth} aria-hidden="true" {...rest} />;
}

export function Brand({ compact = false }) {
  return <span className={`mobile-brand${compact ? " compact" : ""}`}><img src={sitePath("brand/logo-mark.png")} width="44" height="44" alt="" /><span><strong>RWA <em>Sewa.</em></strong>{!compact && <small>Apki society, hamari seva.</small>}</span></span>;
}

export function Badge({ children, tone = "neutral", dot = false }) {
  return <span className={`mobile-badge ${tone}`}>{dot && <i />}{children}</span>;
}

export function Avatar({ name = "Sunita Sharma", small = false }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(x => x.charAt(0)).join("").toUpperCase() || "R";
  return <span className={`mobile-avatar${small ? " small" : ""}`} aria-hidden="true">{initials}</span>;
}

export function SectionHeading({ icon, title, subtitle, action, onAction, count, id }) {
  return <div className="mobile-section-heading"><div><h2 id={id}>{icon && <Icon name={icon} size={21} />}{title}{count !== undefined && <span className="mobile-count">{count}</span>}</h2>{subtitle && <p>{subtitle}</p>}</div>{action && <button type="button" className="mobile-text-button" onClick={onAction}>{action}<Icon name="chevronRight" size={15} /></button>}</div>;
}

export function Empty({ icon = "info", title, children, action, onAction }) {
  return <div className="mobile-empty"><span><Icon name={icon} size={30} /></span><h3>{title}</h3><p>{children}</p>{action && <button type="button" className="mobile-button primary" onClick={onAction}>{action}<Icon name="arrow" size={17} /></button>}</div>;
}

export function Modal({ title, subtitle, children, onClose, wide = false }) {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previously = document.activeElement;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const node = ref.current;
    const first = node?.querySelector("input, select, textarea, button, a[href]");
    first?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") close.current();
      if (e.key !== "Tab" || !node) return;
      const items = [...node.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')];
      if (!items.length) return;
      if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items[items.length - 1].focus(); }
      if (!e.shiftKey && document.activeElement === items[items.length - 1]) { e.preventDefault(); items[0].focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previous; document.removeEventListener("keydown", onKey); previously?.focus?.(); };
  }, []);
  return <div className="mobile-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><section className={`mobile-modal${wide ? " wide" : ""}`} ref={ref} role="dialog" aria-modal="true" aria-labelledby="mobile-dialog-title"><div className="mobile-modal-head"><div><h2 id="mobile-dialog-title">{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button type="button" className="mobile-icon-button" aria-label="Close dialog" onClick={onClose}><Icon name="close" size={23} /></button></div><div className="mobile-modal-body">{children}</div></section></div>;
}

export function Field({ label, children, hint }) {
  return <label className="mobile-field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

export function Toast({ message, onClose }) {
  useEffect(() => { if (!message) return undefined; const timer = setTimeout(onClose, 4500); return () => clearTimeout(timer); }, [message, onClose]);
  if (!message) return null;
  return <div className="mobile-toast" role="status"><span><Icon name="success" size={22} /></span><div>{message}</div><button type="button" aria-label="Dismiss notification" onClick={onClose}><Icon name="close" size={18} /></button></div>;
}

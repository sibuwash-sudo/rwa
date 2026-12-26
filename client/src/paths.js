const base = import.meta.env.BASE_URL.replace(/\/$/, "");

export const sitePath = (path = "") => `${base}/${String(path).replace(/^\/+/, "")}`;

export const routePath = (pathname) => {
  if (base && pathname !== base && !pathname.startsWith(`${base}/`)) return pathname.replace(/\/+$/, "") || "/";
  const relative = base ? pathname.slice(base.length) : pathname;
  return relative.replace(/\/+$/, "") || "/";
};

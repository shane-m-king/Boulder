// Sends people back to the page they wanted once they've logged in. The page
// travels in the URL as /login?next=/players

const AUTH_PAGES = ["/login", "/register"];

// Only accepts pages on this site: anyone can put anything in a link, and
// something like //evil.com would send people elsewhere after logging in
const safePath = (path: string | null): string | null => {
  if (!path?.startsWith("/")) return null;
  let url: URL;
  try {
    url = new URL(path, window.location.origin);
  } catch {
    return null;
  }
  if (url.origin !== window.location.origin) return null;
  if (url.pathname === "/" || AUTH_PAGES.includes(url.pathname)) return null;
  const result = url.pathname + url.search;
  // "/.//evil.com" stays on this origin but tidies up to "//evil.com"
  return result.startsWith("//") ? null : result;
};

// Where to go after logging in, or null for the default page
export const getNextPath = () =>
  safePath(new URLSearchParams(window.location.search).get("next"));

// A login or register URL that leads back to the current page. Between the two
// auth pages, it passes on the page that was already waiting
export const withReturnPath = (authPage: "/login" | "/register") => {
  const { pathname, search } = window.location;
  const next = AUTH_PAGES.includes(pathname) ? getNextPath() : safePath(pathname + search);
  return next ? `${authPage}?${new URLSearchParams({ next })}` : authPage;
};

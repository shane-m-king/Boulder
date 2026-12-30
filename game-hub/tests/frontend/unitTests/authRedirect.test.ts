import { getNextPath, withReturnPath } from "@/helpers/authRedirect";

const visit = (url: string) => window.history.replaceState(null, "", url);

describe("getNextPath", () => {
  it.each(["/players", "/games?search=zelda&page=2", "/profile/123/games"])("accepts %s", (path) => {
    visit(`/login?${new URLSearchParams({ next: path })}`);
    expect(getNextPath()).toBe(path);
  });

  it.each([
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "/\t/evil.com",
    "/.//evil.com",
    "/..//evil.com",
    "javascript:alert(1)",
    "evil.com",
    "/login",
    "/register?next=/players",
    "/",
    "",
  ])("ignores %j", (path) => {
    visit(`/login?${new URLSearchParams({ next: path })}`);
    expect(getNextPath()).toBeNull();
  });

  it("is null without a next page", () => {
    visit("/login");
    expect(getNextPath()).toBeNull();
  });
});

describe("withReturnPath", () => {
  it("leads back to the current page, filters included", () => {
    visit("/games?search=zelda&page=2");
    const url = withReturnPath("/login");
    visit(url);
    expect(getNextPath()).toBe("/games?search=zelda&page=2");
  });

  it("passes the waiting page on between login and register", () => {
    visit("/login?next=%2Fplayers");
    expect(withReturnPath("/register")).toBe("/register?next=%2Fplayers");
  });

  it("adds nothing on the home page", () => {
    visit("/");
    expect(withReturnPath("/login")).toBe("/login");
  });
});

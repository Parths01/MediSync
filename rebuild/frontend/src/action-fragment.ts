// Strip the one-use enrollment action fragment before the async capabilities request or lazy route loading.
// The token never enters local storage, navigation state, cookies, DOM text or logs.
let token: { mode: "verify" | "reset"; value: string } | null = null;
if (
  location.pathname === "/verify-email" ||
  location.pathname === "/reset-password"
) {
  const value = new URLSearchParams(location.hash.slice(1)).get("token");
  if (location.hash)
    history.replaceState(
      history.state,
      "",
      location.pathname + location.search,
    );
  if (value && /^[A-Za-z0-9_-]{43}$/.test(value))
    token = {
      mode: location.pathname === "/verify-email" ? "verify" : "reset",
      value,
    };
}
export function takeActionToken(mode: string) {
  if (token?.mode !== mode) return null;
  const value = token.value;
  token = null;
  return value;
}
export function discardActionToken() {
  token = null;
}

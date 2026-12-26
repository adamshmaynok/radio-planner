/** Opens the locked app with the password, and keeps the opened files on this device. Nothing typed here is sent anywhere. */
const RUN = new URL("run/", location.href.split(/[?#]/)[0]);
const CACHE = "radio-planner-app", MARK = new URL("opened", RUN);
const [form, field, message, show, go] = ["form", "#password", "#message", ".show", ".go"].map((s) => document.querySelector(s));
const say = (text, wrong = false) => { message.textContent = text; field.setAttribute("aria-invalid", String(wrong)); };

const lock = fetch("lock.json", { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
lock.catch(() => {});
const bytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

async function openWith(password) {
  const { version, salt, iterations, iv } = await lock;
  const locked = await fetch(`app.${version}.locked`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); });
  const typed = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFKC").trim()), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: bytes(salt), iterations }, typed, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const zipped = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(iv) }, key, locked).catch(() => null);
  if (!zipped) return false;
  const files = await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
  await caches.delete(CACHE);
  const cache = await caches.open(CACHE);
  await Promise.all(files.map(({ path, type, text }) => cache.put(new URL(path, RUN), new Response(text, { headers: { "Content-Type": type } }))));
  await cache.put(MARK, new Response(version));
  return true;
}

async function enter() {
  const worker = await navigator.serviceWorker.register("run-worker.js", { scope: RUN.pathname, updateViaCache: "none" });
  const next = worker.active ? null : worker.installing ?? worker.waiting;
  if (next) await new Promise((done, fail) => {
    const check = () => { if (next.state === "activated") done(); if (next.state === "redundant") fail(new Error("worker")); };
    next.addEventListener("statechange", check); check();
  });
  // Whoever comes in from the Hebrew page gets a Hebrew app, unless they chose otherwise.
  try { if (!localStorage.getItem("language")) localStorage.setItem("language", "he"); } catch { /* the app then opens in English */ }
  location.replace(RUN);
}

show.addEventListener("click", () => {
  const visible = field.type === "password";
  field.type = visible ? "text" : "password";
  show.textContent = visible ? "הסתרה" : "הצגה"; show.setAttribute("aria-pressed", String(visible)); field.focus();
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  go.disabled = true; go.textContent = "פותח…"; say("");
  try {
    if (await openWith(field.value)) return await enter();
    say("הסיסמה לא נכונה. בדוק אותיות גדולות וקטנות ומקפים.", true); field.select();
  } catch {
    say("לא הצלחנו לפתוח את המערכת. בדוק את החיבור לאינטרנט, רענן את הדף ונסה שוב.");
  }
  go.disabled = false; go.textContent = "כניסה";
});

if (!globalThis.crypto?.subtle || !navigator.serviceWorker || !globalThis.caches || !globalThis.DecompressionStream) {
  go.disabled = true; say("הדפדפן הזה לא תומך בפתיחת המערכת. נסה דפדפן מעודכן, ולא בגלישה פרטית.");
} else if (new URLSearchParams(location.search).has("lock")) {
  await caches.delete(CACHE); history.replaceState(null, "", location.pathname);
} else {
  // Already opened on this device, and nothing newer is online.
  const opened = await caches.match(MARK).then((r) => r?.text());
  if (opened && opened === await lock.then((l) => l.version, () => opened)) await enter().catch(() => {});
}

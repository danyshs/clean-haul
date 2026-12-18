
import { useEffect, useState } from "preact/hooks";
import type { JSX } from "preact";
import { BoardPage } from "./pages/board";
import { DriverPage } from "./pages/driver";
import { PlantPage } from "./pages/plant";
import { PropertyPage } from "./pages/property";
import { ServiceWorkerRegister } from "./components/ServiceWorkerRegister";
import { useI18n, LangToggle } from "./lib/i18n";

function currentPath(): string {
  const p = window.location.pathname.replace(/\/+$/, "");
  return p === "" ? "/" : p;
}

function currentLoc(): { path: string; search: string } {
  return { path: currentPath(), search: window.location.search };
}

// Keep role switches and dispatch jumps inside the SPA so offline mode and
// demo-bar toggles survive navigation without a full reload.
export function navigate(to: string): void {
  const target = new URL(to, window.location.origin);
  if (target.origin !== window.location.origin) {
    window.location.href = target.href;
    return;
  }
  window.history.pushState(null, "", target.pathname + target.search + target.hash);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function NavLink({ href, current, label }: { href: string; current: "page" | undefined; label: string }): JSX.Element {
  return (
    <a
      href={href}
      aria-current={current}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        navigate(href);
      }}
    >
      {label}
    </a>
  );
}

function Nav({ path }: { path: string }): JSX.Element {
  const current = (href: string): "page" | undefined => (path === href ? "page" : undefined);
  const { t } = useI18n();
  return (
    <nav className="topnav" aria-label={t("nav_aria")}>
      <div className="navrow">
        <strong>{t("brand")}</strong>
        <span className="spacer" />
        <LangToggle />
        <a href="https://www.cleanhaul.tech">{t("nav_site")}</a>
      </div>
      <div className="navrow roles">
        <NavLink href="/" current={current("/")} label={t("nav_board")} />
        <NavLink href="/property" current={current("/property")} label={t("nav_property")} />
        <NavLink href="/driver" current={current("/driver")} label={t("nav_driver")} />
        <NavLink href="/plant" current={current("/plant")} label={t("nav_plant")} />
      </div>
    </nav>
  );
}

export function App(): JSX.Element {
  const [loc, setLoc] = useState(currentLoc);
  useEffect(() => {
    const onPop = (): void => setLoc(currentLoc());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  let page: JSX.Element;
  switch (loc.path) {
    case "/driver": page = <DriverPage search={loc.search} />; break;
    case "/plant": page = <PlantPage />; break;
    case "/property": page = <PropertyPage />; break;
    default: page = <BoardPage />; break;
  }

  return (
    <>
      <Nav path={loc.path} />
      <main className="shell">{page}</main>
      <ServiceWorkerRegister />
    </>
  );
}


import { useEffect, useState } from "preact/hooks";
import type { JSX } from "preact";
import { BoardPage } from "./pages/board";
import { DriverPage } from "./pages/driver";
import { PlantPage } from "./pages/plant";
import { PropertyPage } from "./pages/property";
import { ServiceWorkerRegister } from "./components/ServiceWorkerRegister";
import { useI18n, LangToggle } from "./lib/i18n";

function currentPage(): string {

  const p = window.location.pathname.replace(/\/+$/, "");
  return p === "" ? "/" : p;
}

function Nav({ path }: { path: string }): JSX.Element {
  const current = (href: string): "page" | undefined => (path === href ? "page" : undefined);
  const { t } = useI18n();
  return (
    <nav className="topnav" aria-label="Cambiar de rol">
      <div className="navrow">
        <strong>{t("brand")}</strong>
        <span className="spacer" />
        <LangToggle />
        <a href="https://www.cleanhaul.tech">{t("nav_site")}</a>
      </div>
      <div className="navrow roles">
        <a href="/" aria-current={current("/")}>{t("nav_board")}</a>
        <a href="/property" aria-current={current("/property")}>{t("nav_property")}</a>
        <a href="/driver" aria-current={current("/driver")}>{t("nav_driver")}</a>
        <a href="/plant" aria-current={current("/plant")}>{t("nav_plant")}</a>
      </div>
    </nav>
  );
}

export function App(): JSX.Element {
  const [path, setPath] = useState<string>(currentPage());
  useEffect(() => {
    const onPop = (): void => setPath(currentPage());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  let page: JSX.Element;
  switch (path) {
    case "/driver": page = <DriverPage />; break;
    case "/plant": page = <PlantPage />; break;
    case "/property": page = <PropertyPage />; break;
    default: page = <BoardPage />; break;
  }

  return (
    <>
      <Nav path={path} />
      <main className="shell">{page}</main>
      <ServiceWorkerRegister />
    </>
  );
}

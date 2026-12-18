
import { useEffect, useState } from "preact/hooks";
import type { JSX } from "preact";
import QRCode from "qrcode";
import { useI18n } from "../lib/i18n";

export const SANDBOX_WA_NUMBER = "+17372508034";
export const SANDBOX_JOIN_CODE = "join twilio-trial";

export function sandboxLink(): string {
  return `https://wa.me/${SANDBOX_WA_NUMBER.replace(/\D/g, "")}?text=${encodeURIComponent(SANDBOX_JOIN_CODE)}`;
}

export function WhatsAppQRCard(): JSX.Element {
  const [svg, setSvg] = useState<string | null>(null);
  const { t } = useI18n();
  const link = sandboxLink();

  useEffect(() => {
    let cancelled = false;
    QRCode.toString(link, { type: "svg", margin: 1, width: 220 })
      .then((s: string) => { if (!cancelled) setSvg(s); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [link]);

  return (
    <div className="panel" aria-label={t("wa_aria")}>
      <div className="inline" style={{ alignItems: "flex-start" }}>
        {svg !== null ? (
          <div className="qrframe" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
        ) : (
          <div className="qrframe" aria-hidden="true"><p>{t("wa_placeholder")}</p></div>
        )}
        <div style={{ maxWidth: "20rem" }} className="stack">
          <h3 style={{ marginTop: 0 }}>WhatsApp</h3>
          <a className="cta" href={link} style={{ display: "block", textAlign: "center" }}>{t("wa_cta")}</a>
          <ol style={{ margin: 0, paddingLeft: "1.2rem" }}>
            <li>{t("wa_step1")}</li>
            <li>{t("wa_step2_prefix")} <strong>SOLICITAR</strong></li>
          </ol>
          <small>{t("wa_note")}</small>
        </div>
      </div>
    </div>
  );
}

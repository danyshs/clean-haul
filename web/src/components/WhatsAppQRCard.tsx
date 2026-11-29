
import { useEffect, useState } from "preact/hooks";
import type { JSX } from "preact";
import QRCode from "qrcode";

export const SANDBOX_WA_NUMBER = "+17372508034";
export const SANDBOX_JOIN_CODE = "join twilio-trial";

export function sandboxLink(): string {
  return `https://wa.me/${SANDBOX_WA_NUMBER.replace(/\D/g, "")}?text=${encodeURIComponent(SANDBOX_JOIN_CODE)}`;
}

export function WhatsAppQRCard(): JSX.Element {
  const [svg, setSvg] = useState<string | null>(null);
  const link = sandboxLink();

  useEffect(() => {

    let cancelled = false;
    QRCode.toString(link, { type: "svg", margin: 1, width: 220 })
      .then((s: string) => { if (!cancelled) setSvg(s); })
      .catch(() => {   });
    return () => { cancelled = true; };
  }, [link]);

  return (
    <div className="panel" aria-label="Tarjeta QR de WhatsApp">
      <div className="inline" style={{ alignItems: "flex-start" }}>
        <div className="qrframe" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg ?? "<p>QR se genera al abrir la app / QR renders on app open</p>" }} />
        <div style={{ maxWidth: "20rem" }} className="stack">
          <h3 style={{ marginTop: 0 }}>WhatsApp</h3>
          <a className="cta" href={link} style={{ display: "block", textAlign: "center" }}>Abrir WhatsApp Sandbox</a>
          <ol style={{ margin: 0, paddingLeft: "1.2rem" }}>
            <li>Envía el mensaje preparado (join)</li>
            <li>Escribe <strong>SOLICITAR</strong></li>
          </ol>
          <small>La fila nueva aparece en este tablero en segundos. Sin respuesta de texto — el tablero es el recibo.</small>
        </div>
      </div>
    </div>
  );
}

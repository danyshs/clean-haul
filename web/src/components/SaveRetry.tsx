
import type { JSX } from "preact";
import { useI18n } from "../lib/i18n";

export function SaveRetry({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}): JSX.Element {
  const { t } = useI18n();
  return (
    <p className="badge badge-warn" role="alert">
      {t("save_not_saved")} {message}{" "}
      <small>{t("save_preserved")}</small>{" "}
      <button type="button" onClick={onRetry} aria-label="Reintentar guardado (Retry save)">
        {t("save_retry")}
      </button>
    </p>
  );
}

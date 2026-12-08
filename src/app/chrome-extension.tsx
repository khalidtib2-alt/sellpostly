"use client";

import { chromeExtensionUrl } from "../lib/chrome-extension-url";
import { useLanguage } from "./language-context";
import type { Message } from "./translations";

export function ChromeExtensionLink({
  className,
  label = "Chrome Extension",
}: {
  className?: string;
  label?: Message;
}) {
  const { t } = useLanguage();
  return <a className={className} href={chromeExtensionUrl()} target="_blank" rel="noopener noreferrer">
    {t(label)}
  </a>;
}

export function ChromeExtensionSetup() {
  const { t } = useLanguage();
  const linkClass = "font-semibold text-emerald-800 underline underline-offset-4";

  return <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-slate-900 sm:p-6">
    <h2 className="text-xl font-bold">{t("Set up the SellPostly Chrome extension")}</h2>
    <ol className="mt-3 list-decimal space-y-2 ps-5">
      <li><ChromeExtensionLink className={linkClass} label="Add to Chrome" /></li>
      <li>{t("Pin SellPostly to your Chrome toolbar.")}</li>
      <li>{t("On a product page, click SellPostly and select Import From Current Page. With Pro, use Send to My Shop to save it.")}</li>
    </ol>
    <p className="mt-4 text-sm text-slate-700">
      {t("If the Chrome Web Store listing is still awaiting approval or unavailable, you can import a supported product URL in the web formatter or enter the details manually.")}
    </p>
    <a className={`${linkClass} mt-2 inline-block`} href="/#formatter">{t("Use the free web formatter")}</a>
  </section>;
}

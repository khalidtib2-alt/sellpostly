import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { chromeExtensionUrl } from "../src/lib/chrome-extension-url";

const officialListing = "https://chromewebstore.google.com/detail/sellpostly/lgjnmbcjgkobjfecklpbapgkcdckliji";
const configuredListing = "https://chromewebstore.google.com/detail/sellpostly/lgjnmbcjgkobjfecklpbapgkcdckliji?utm_source=website";

test("extension URL falls back to the official listing for missing or unsafe configuration", (t) => {
  const key = "NEXT_PUBLIC_CHROME_EXTENSION_URL";
  const previous = process.env[key];
  t.after(() => {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  });

  delete process.env[key];
  assert.equal(chromeExtensionUrl(), officialListing);
  for (const invalid of ["", "  ", "javascript:alert(1)", "https://chromewebstore.google.com.example.com/detail/sellpostly", "https://chromewebstore.google.com/"]) {
    process.env[key] = invalid;
    assert.equal(chromeExtensionUrl(), officialListing, invalid);
  }
});

test("navbar, onboarding and setup CTAs open the configured listing in all four locales", () => {
  const result = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { createElement as h } from "react";
    import { renderToStaticMarkup } from "react-dom/server";
    import { parseHTML } from "linkedom";
    import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime.js";
    import { LanguageProvider } from "./src/app/language-context.tsx";
    import { Header } from "./src/app/site-shell.tsx";
    import Guide from "./src/app/how-it-works/page.tsx";
    import Dashboard from "./src/app/dashboard/page.tsx";
    import Extension from "./src/app/extension/page.tsx";

    const expectedUrl = process.env.NEXT_PUBLIC_CHROME_EXTENSION_URL;
    for (const [locale, navbar, install, getExtension] of [
      ["en", "Chrome Extension", "Add to Chrome", "Get Chrome Extension"],
      ["fr", "Extension Chrome", "Ajouter à Chrome", "Obtenir l’extension Chrome"],
      ["es", "Extensión de Chrome", "Añadir a Chrome", "Obtener extensión de Chrome"],
      ["ar", "إضافة كروم", "الإضافة إلى Chrome", "احصل على إضافة كروم"],
    ]) {
      for (const [Component, expectedLabels] of [
        [Header, [navbar, navbar]],
        [Guide, [install, getExtension]],
        [Dashboard, [install]],
        [Extension, [install]],
      ]) {
        const markup = renderToStaticMarkup(h(PathnameContext.Provider, { value: "/" },
          h(LanguageProvider, { initialLanguage: locale }, h(Component))));
        const { document } = parseHTML("<html><body>" + markup + "</body></html>");
        const links = Array.from(document.querySelectorAll('a[href^="https://chromewebstore.google.com"]'));
        assert.deepEqual(links.map(link => link.textContent.trim()), expectedLabels, locale + " " + Component.name);
        for (const link of links) {
          assert.equal(link.getAttribute("href"), expectedUrl);
          assert.equal(link.getAttribute("target"), "_blank");
          assert.equal(link.getAttribute("rel"), "noopener noreferrer");
        }
        if (Component !== Header) {
          const banner = links[0].closest("section");
          assert.equal(banner.querySelectorAll("ol > li").length, 3);
          assert.ok(banner.querySelector('a[href="/#formatter"]')?.textContent);
        }
      }
    }
  `], {
    encoding: "utf8",
    env: { ...process.env, NEXT_PUBLIC_CHROME_EXTENSION_URL: configuredListing },
    timeout: 60_000,
  });
  assert.equal(result.status, 0, result.stderr || result.stdout || result.error?.message);
});

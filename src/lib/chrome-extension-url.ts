const defaultListingUrl = "https://chromewebstore.google.com/detail/sellpostly/lgjnmbcjgkobjfecklpbapgkcdckliji";

export function chromeExtensionUrl() {
  const configured = process.env.NEXT_PUBLIC_CHROME_EXTENSION_URL?.trim();
  if (!configured) return defaultListingUrl;

  try {
    const url = new URL(configured);
    if (url.origin === "https://chromewebstore.google.com" &&
        !url.username && !url.password &&
        /^\/detail\/(?:[^/]+\/)?[a-p]{32}\/?$/.test(url.pathname)) {
      return url.href;
    }
  } catch {
    // Use the official SellPostly listing if the configured URL is malformed.
  }
  return defaultListingUrl;
}

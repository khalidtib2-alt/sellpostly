import { pageMetadata } from "../site";
import { Localized, LocalizedPage } from "../localized";
import { ChromeExtensionSetup } from "../chrome-extension";

const intro = "Format seller listings and creator posts from the Chrome toolbar.";

export const metadata = pageMetadata("/extension", "SellPostly Chrome Extension | Installation Guide", intro);

export default function ExtensionPage() {
  return <LocalizedPage title={"SellPostly Chrome Extension"} intro={intro}>
    <ChromeExtensionSetup />
    <section>
      <h2 className="text-2xl font-bold text-slate-900"><Localized message={"Format and copy a post"} /></h2>
      <p className="mt-3"><Localized message={"In Seller Mode, enter your product name, price, delivery details, and features. In Creator Mode, paste your draft or hook."} /></p>
      <p className="mt-3"><Localized message={"Select "} /><strong><Localized message={"Format Posts"} /></strong><Localized message={", choose a platform tab, and click "} /><strong><Localized message={"Copy"} /></strong><Localized message={". Paste the text into the platform, review it, and publish when ready."} /></p>
    </section>
  </LocalizedPage>;
}

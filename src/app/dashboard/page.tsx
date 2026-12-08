import { pageMetadata } from '../site';
import { ChromeExtensionSetup } from '../chrome-extension';
import DashboardTabs from './dashboard-tabs';
export const metadata={...pageMetadata('/dashboard','Seller Dashboard | SellPostly','Manage your shop orders, fulfillment, escrow balances and payout requests.'),robots:{index:false,follow:false}};
export default function Page(){
 return <>
  <div className="mx-auto max-w-7xl px-5 pt-6"><ChromeExtensionSetup/></div>
  <DashboardTabs/>
 </>;
}

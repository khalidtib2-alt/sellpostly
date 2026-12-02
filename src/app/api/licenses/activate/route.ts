import {activateShopLicense} from '../../../../lib/activate-shop-license';

export const runtime='nodejs';
export async function POST(request:Request) {
  return activateShopLicense(request);
}

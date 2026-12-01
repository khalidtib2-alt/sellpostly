import PricingContent from './pricing-content';
import {pricingMetadata} from './pricing-data';

export const metadata = pricingMetadata();
export default function PricingPage() {
  return <PricingContent/>;
}

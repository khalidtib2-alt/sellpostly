import {pageSeo} from '../../lib/marketing-seo';
import LocalizedSeo from '../localized-seo';
import StudioWorkspace from './studio-workspace';
export const metadata=pageSeo('tools');
export default function Page(){return <><LocalizedSeo kind="tools"/><StudioWorkspace/></>;}

import {licenseAdminHandlers} from '../../../../lib/license-keys';

export const runtime='nodejs';
const handlers=licenseAdminHandlers();
export const GET=handlers.GET;
export const POST=handlers.POST;
export const DELETE=handlers.DELETE;

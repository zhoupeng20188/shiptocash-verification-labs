import { brokenRedirect } from '../../lib/downloads.mjs';
export const prerender = false;
export const GET = ({ request }) => brokenRedirect(request);

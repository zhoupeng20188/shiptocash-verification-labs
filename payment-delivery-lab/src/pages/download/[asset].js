import { serveDownload } from '../../lib/downloads.mjs';
export const prerender = false;
export const GET = ({ request, params }) => serveDownload(request, params.asset);

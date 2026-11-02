import { receiveWebhook } from '../../lib/webhook.mjs';
export const prerender = false;
export const POST = ({ request }) => receiveWebhook(request);

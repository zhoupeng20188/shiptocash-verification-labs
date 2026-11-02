import { resolve } from 'node:path';

export function config() {
  const env = process.env;
  for (const name of ['WEBHOOK_SECRET', 'DOWNLOAD_SECRET', 'LAB_STATE_DIR']) {
    if (!env[name]) throw new Error(`Missing ${name}`);
  }
  if (env.WEBHOOK_SECRET === env.DOWNLOAD_SECRET) throw new Error('Use distinct signing keys');
  return {
    webhookKey: env.WEBHOOK_SECRET,
    downloadKey: env.DOWNLOAD_SECRET,
    stateDir: resolve(env.LAB_STATE_DIR),
    store: env.EXPECTED_STORE_ID || '41001',
    product: env.EXPECTED_PRODUCT_ID || '52001',
    brokenDemo: env.LAB_ENABLE_BROKEN_DEMO === '1',
  };
}

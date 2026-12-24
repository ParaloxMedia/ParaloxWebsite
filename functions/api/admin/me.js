import { json } from '../../_lib/util.js';

export const onRequestGet = ({ data, env }) =>
  json({ email: data.admin.email, dev: !!data.admin.dev, owner: !!data.admin.owner, billing: !!data.admin.billing, accessConfigured: !!data.admin.configured, db: !!env.DB, files: !!env.FILES, images: !!(env.FILES || env.DB), drive: !!(env.APPS_SCRIPT_URL && env.APPS_SCRIPT_ADMIN_KEY), deployHook: !!env.DEPLOY_HOOK_URL });

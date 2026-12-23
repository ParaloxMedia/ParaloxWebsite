import { json } from '../../_lib/util.js';

export const onRequestGet = ({ data, env }) =>
  json({ email: data.admin.email, dev: !!data.admin.dev, db: !!env.DB, files: !!env.FILES, deployHook: !!env.DEPLOY_HOOK_URL });

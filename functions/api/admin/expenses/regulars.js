// GET/PUT { regulars: [...] } → the monthly payments list (salaries, rent, subscriptions).
// Main admins and billing access only: it can carry salary amounts.
import { bad, json, needBindings, readJson } from '../../../_lib/util.js';
import { cleanRegulars, readRegulars, saveRegulars, seesAll } from '../../../_lib/expenses.js';

export async function onRequestGet({ env, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  if (!seesAll(data.admin)) return bad('Only finance can see monthly payments.', 403);
  return json({ regulars: await readRegulars(env) });
}

export async function onRequestPut({ request, env, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  if (!seesAll(data.admin)) return bad('Only finance can change monthly payments.', 403);
  const { regulars, error } = cleanRegulars(await readJson(request));
  if (error) return bad(error);
  await saveRegulars(env, regulars);
  return json({ regulars });
}

// POST /api/admin/business-checks/<id>/drive → make this check's Google Drive folder, or find it again
// and update its report (Hub: "Create Drive folder" / "Try again"). Safe to repeat: the script finds
// the folder by the check id, so it never makes a second one. Answers { check } with the folder
// state, 409 when the folder state can't be recorded yet (migration 0013), 502 when Drive failed.
import { bad, json, needBindings } from '../../../../_lib/util.js';
import { CHECK_ID_RE, driveOn, makeDriveFolder, shapeCheck } from '../../../../_lib/businessChecks.js';

export async function onRequestPost({ env, params }, deps = {}) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  if (!CHECK_ID_RE.test(params.id || '')) return bad('Not found', 404);
  if (!driveOn(env)) return bad('The Drive folder copy isn’t set up. Add BC_DRIVE_URL and BC_DRIVE_SECRET (see BUSINESS_CHECKS.md).', 400);
  const get = () => env.DB.prepare('SELECT * FROM business_checks WHERE id = ?').bind(params.id).first();
  const row = await get();
  if (!row) return bad('Not found', 404);
  if (!('drive_status' in row)) return bad('Apply migrations/0013_business_check_drive.sql first, so Hub can remember each check’s folder.', 409);
  const r = await makeDriveFolder(env, shapeCheck(row), { fetchImpl: deps.fetchImpl || fetch });
  const check = shapeCheck(await get());
  return r.ok ? json({ check }) : json({ error: r.error, check }, 502);
}

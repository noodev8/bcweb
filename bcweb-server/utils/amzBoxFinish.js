/*
=======================================================================================================================================
Module: utils/amzBoxFinish.js  (THE copy — the AMZ box button: Pack box or Royal Mail)
=======================================================================================================================================
ONE CHOICE FOR EVERYONE (owner, 2026-12-02: "a swap for pack box or for royal mail for amz shipment - goods in amz ... whichever one
isnt selected gets hidden" — then "its just one choice - not per user for this"). 'pack' = everyone gets Pack box, 'royalmail' =
everyone gets Royal Mail, on AMZ Shipment and Goods In; the other is hidden. Switched on Admin -> Users (routes/amz-box-finish-set.js),
read by GET /me. Hidden on screen only — the pack / Royal Mail routes refuse nothing on it.

WHERE IT LIVES: app_users.amz_box_finish (migration 20261202 — no settings table, owner's rule: no new tables). The write sets it on
EVERY row; the read takes the oldest row's (lowest id), so a login added later by scripts/seed-user.js (column default 'pack') never
changes it. Nothing else reads the column.
=======================================================================================================================================
*/

const FINISHES = { pack: 'Pack box', royalmail: 'Royal Mail' };

// `db` = the pool's query helper or a transaction client — anything with .query().
async function readAmzBoxFinish(db) {
  const r = await db.query('SELECT amz_box_finish FROM app_users ORDER BY id LIMIT 1');
  return r.rows[0]?.amz_box_finish === 'royalmail' ? 'royalmail' : 'pack';
}

async function setAmzBoxFinish(client, finish) {
  if (!Object.prototype.hasOwnProperty.call(FINISHES, finish)) throw new Error(`Unknown AMZ box finish: ${finish}`);
  await client.query('UPDATE app_users SET amz_box_finish = $1', [finish]);
}

module.exports = { FINISHES, readAmzBoxFinish, setAmzBoxFinish };

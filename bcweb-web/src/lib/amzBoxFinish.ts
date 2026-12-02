'use client';
/*
=======================================================================================================================================
lib/amzBoxFinish — the AMZ box button: Pack box or Royal Mail (server utils/amzBoxFinish.js, THE copy)
=======================================================================================================================================
ONE CHOICE FOR EVERYONE (owner, 2026-12-02: "whichever one isnt selected gets hidden ... its just one choice - not per user"), switched
on Admin -> Users. AMZ Shipment and Goods In show only that button (a box Royal Mail was already pressed on still shows Royal Mail, so
it can be finished — that rule sits on the screens).

READ FRESH EACH TIME A SCREEN OPENS: GET /me under a key of its own per visit, never AuthContext's /me (read once per page load), so a
switch made on the Users screen shows the next time either screen is opened — no browser refresh needed (the first version waited for
one, owner 2026-12-02: "doesnt seem to work"). null = not answered yet (neither button shows for that moment); a failed read = Pack box.
=======================================================================================================================================
*/

import { useState } from 'react';
import { getMe, type AmzBoxFinish } from './api';
import { useApiQuery } from './useApiQuery';

export function useAmzBoxFinish(): { finish: AmzBoxFinish | null; refresh: () => Promise<unknown> } {
  const [visit] = useState(() => Math.random());
  const q = useApiQuery(['amz-box-finish', visit], getMe);
  return { finish: q.data ? q.data.amz_box_finish : q.error ? 'pack' : null, refresh: q.refresh };
}

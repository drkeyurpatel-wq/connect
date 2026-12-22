-- One more RoboLapCon function, missed by 0010 because of its name. It only read public.events, which is gone.
-- Rollback: none; the function has nothing left to read.
drop function public.get_event_by_slug(text);

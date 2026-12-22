-- Fixes to the old public schema asked for by the owner on 21 Dec 2026 ("Do both"), from Supabase's security advisor.
-- Changes settings and grants only. No table, policy or function body in public is altered, renamed or dropped.
-- Checked before and after, in rolled-back transactions: a website visitor's appointment is accepted and reaches the lead relay; visitors can
-- still read doctors, centres and specialities; a new sign-in account is still created; the prototype tables' triggers still run.
-- Rollback: alter function ... reset search_path for the eight functions; grant execute on the three trigger functions to public.

-- A fixed search path on each function the advisor listed. h1t_set_updated_at belongs to another tool and is left alone.
alter function public.set_updated_at() set search_path = '';
alter function public.update_updated_at() set search_path = '';
alter function public.is_admin() set search_path = '';
alter function public.is_manager() set search_path = '';
alter function public.has_centre_access(uuid) set search_path = '';
alter function public.is_lead_owner(uuid) set search_path = '';
alter function public.audit_row_change() set search_path = public;
alter function public.notify_leadsquared_relay() set search_path = public;

-- Three trigger functions were listed as callable through the API. They run only as triggers, which does not need this right.
revoke execute on function public.audit_row_change(), public.handle_new_auth_user(), public.notify_leadsquared_relay() from public, anon, authenticated;

-- Deliberately not changed:
--   is_admin, is_manager, has_centre_access, is_lead_owner stay callable: the access rules on the website's own tables (doctors, centres,
--   specialities and others) call them for every visitor, so taking the right away would break the website. They only answer true or false about the caller.
--   chat_messages and chat_sessions have row-level security and no policy, which means only the server can use them. That is the safe state.
--   pg_trgm, moddatetime and pg_net stay in public: moving them could break the website's lead relay and search.

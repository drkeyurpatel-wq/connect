-- Adds crm to the schemas the API serves, on the owner's word (17 Dec 2026).
-- The list before this was: public, graphql_public (read from the live API first, so nothing is lost).
-- This is a database setting; it takes the place of the "Exposed schemas" box in the Supabase dashboard,
-- so later changes to that list are made here too.
-- Rollback: alter role authenticator reset pgrst.db_schemas; notify pgrst, 'reload config';
alter role authenticator set pgrst.db_schemas = 'public, graphql_public, crm';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';

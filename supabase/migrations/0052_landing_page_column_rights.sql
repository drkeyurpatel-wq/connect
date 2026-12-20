-- Found in testing: staff could change a page's status directly, skipping the publish rule. Staff may now change only the title, language and blocks;
-- making a page and putting it live go through the rules in 0051. Touches nothing in public.
-- Rollback: grant insert, update on crm.landing_page to authenticated;
revoke insert, update, delete on crm.landing_page from authenticated;
grant update (title, language, blocks) on crm.landing_page to authenticated;

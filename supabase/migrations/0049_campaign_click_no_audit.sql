-- Phase 5, slice 1 fix: clicks on a short link hold nothing about a person and use a number as their key, which the audit trigger cannot store.
-- Rollback: alter table crm.campaign_click enable trigger campaign_click_audit;
alter table crm.campaign_click disable trigger campaign_click_audit;
comment on table crm.campaign_click is 'One row each time a campaign''s short link or QR code is opened. Holds nothing about the person, so it is not written to the audit log.';

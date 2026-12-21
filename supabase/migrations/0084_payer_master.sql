-- The payer list: every insurer, TPA, government scheme and corporate the cashless desk deals with.
-- Sources, 21 Dec 2026: Health1's own ClaimOne payer list (with how often each has been used there), and the member list of the
-- General Insurance Council (gicouncil.in) for insurers' current names. Reinsurers, crop, export-credit and the agriculture
-- insurer are left out. Names changed recently carry the old name in brackets so staff recognise them.
-- A new column, kind, says what each payer is (insurer, TPA, scheme, corporate, self-pay); payer_type keeps saying how the patient
-- pays and is unchanged everywhere. Display order follows how often Health1 used each payer in ClaimOne, busiest first.
-- Rollback: remove column crm.payer.kind in a later migration the owner approves; set active = false on
-- the rows added here (codes listed below); rename PMJAY back to 'PMJAY'.

alter table crm.payer add column if not exists kind text not null default 'insurer'
  check (kind in ('insurer', 'tpa', 'scheme', 'corporate', 'self'));
comment on column crm.payer.kind is 'What the payer is: an insurance company, a TPA acting for insurers, a government scheme, a corporate, or the patient paying.';
update crm.payer set kind = 'self' where payer_type = 'cash';
update crm.payer set kind = 'scheme', name = 'PMJAY / MA (Gujarat)' where code = 'PMJAY';

insert into crm.payer (code, name, payer_type, kind, display_order, active) values
  -- Government schemes
  ('PMJAY_RJ', 'MAA Yojana / PMJAY (Rajasthan)', 'pmjay', 'scheme', 3, true),
  ('CGHS', 'CGHS', 'other_scheme', 'scheme', 4, true),
  ('ESIC', 'ESIC', 'other_scheme', 'scheme', 5, true),
  ('ECHS', 'ECHS', 'other_scheme', 'scheme', 6, true),
  -- TPAs (Health1's ClaimOne list, busiest first)
  ('TPA_MEDI_ASSIST', 'Medi Assist TPA', 'insurance', 'tpa', 10, true),
  ('TPA_MDINDIA', 'MDIndia Health Insurance TPA', 'insurance', 'tpa', 11, true),
  ('TPA_HERITAGE', 'Heritage Health TPA', 'insurance', 'tpa', 12, true),
  ('TPA_VIDAL', 'Vidal Health TPA', 'insurance', 'tpa', 13, true),
  ('TPA_MEDSAVE', 'Medsave Health Insurance TPA', 'insurance', 'tpa', 14, true),
  ('TPA_PARAMOUNT', 'Paramount Health Services TPA', 'insurance', 'tpa', 15, true),
  ('TPA_HEALTH_INDIA', 'Health India Insurance TPA', 'insurance', 'tpa', 16, true),
  ('TPA_HITPA', 'Health Insurance TPA of India', 'insurance', 'tpa', 17, true),
  ('TPA_GENINS', 'Genins India Insurance TPA', 'insurance', 'tpa', 18, true),
  ('TPA_VOLO', 'Volo Health Insurance TPA', 'insurance', 'tpa', 19, true),
  ('TPA_FHPL', 'Family Health Plan TPA', 'insurance', 'tpa', 20, true),
  ('TPA_ERICSON', 'Ericson TPA', 'insurance', 'tpa', 21, true),
  ('TPA_GOOD_HEALTH', 'Good Health Insurance TPA', 'insurance', 'tpa', 22, true),
  ('TPA_SAFEWAY', 'Safeway Insurance TPA', 'insurance', 'tpa', 23, true),
  ('TPA_PARK', 'Park Mediclaim TPA', 'insurance', 'tpa', 24, true),
  ('TPA_RAKSHA', 'Raksha Health Insurance TPA', 'insurance', 'tpa', 25, true),
  -- Insurers Health1 already works with (ClaimOne), busiest first
  ('INS_BAJAJ', 'Bajaj General Insurance (formerly Bajaj Allianz)', 'insurance', 'insurer', 30, true),
  ('INS_HDFC_ERGO', 'HDFC ERGO General Insurance', 'insurance', 'insurer', 31, true),
  ('INS_ADITYA_BIRLA', 'Aditya Birla Health Insurance', 'insurance', 'insurer', 32, true),
  ('INS_TATA_AIG', 'Tata AIG General Insurance', 'insurance', 'insurer', 33, true),
  ('INS_SBI', 'SBI General Insurance', 'insurance', 'insurer', 34, true),
  ('INS_IFFCO_TOKIO', 'IFFCO Tokio General Insurance', 'insurance', 'insurer', 35, true),
  ('INS_CHOLA', 'Cholamandalam MS General Insurance', 'insurance', 'insurer', 36, true),
  ('INS_UNIVERSAL_SOMPO', 'Universal Sompo General Insurance', 'insurance', 'insurer', 37, true),
  ('INS_INDUSIND', 'IndusInd General Insurance (formerly Reliance General)', 'insurance', 'insurer', 38, true),
  ('INS_CARE', 'Care Health Insurance', 'insurance', 'insurer', 39, true),
  ('INS_DIGIT', 'Go Digit General Insurance', 'insurance', 'insurer', 40, true),
  ('INS_MANIPAL_CIGNA', 'ManipalCigna Health Insurance', 'insurance', 'insurer', 41, true),
  ('INS_GENERALI', 'Generali Central Insurance (formerly Future Generali)', 'insurance', 'insurer', 42, true),
  ('INS_ICICI_LOMBARD', 'ICICI Lombard General Insurance', 'insurance', 'insurer', 43, true),
  ('INS_STAR', 'Star Health and Allied Insurance', 'insurance', 'insurer', 44, true),
  ('INS_NIVA_BUPA', 'Niva Bupa Health Insurance', 'insurance', 'insurer', 45, true),
  -- Government-owned insurers
  ('INS_NEW_INDIA', 'The New India Assurance', 'insurance', 'insurer', 50, true),
  ('INS_UNITED_INDIA', 'United India Insurance', 'insurance', 'insurer', 51, true),
  ('INS_ORIENTAL', 'The Oriental Insurance', 'insurance', 'insurer', 52, true),
  ('INS_NATIONAL', 'National Insurance', 'insurance', 'insurer', 53, true),
  -- Other GIC member insurers that sell health cover
  ('INS_ACKO', 'Acko General Insurance', 'insurance', 'insurer', 60, true),
  ('INS_ZURICH_KOTAK', 'Zurich Kotak General Insurance', 'insurance', 'insurer', 61, true),
  ('INS_LIBERTY', 'Liberty General Insurance', 'insurance', 'insurer', 62, true),
  ('INS_MAGMA', 'Magma General Insurance', 'insurance', 'insurer', 63, true),
  ('INS_ROYAL_SUNDARAM', 'Royal Sundaram General Insurance', 'insurance', 'insurer', 64, true),
  ('INS_SHRIRAM', 'Shriram General Insurance', 'insurance', 'insurer', 65, true),
  ('INS_RAHEJA_QBE', 'Raheja QBE General Insurance', 'insurance', 'insurer', 66, true),
  ('INS_ZUNO', 'Zuno General Insurance', 'insurance', 'insurer', 67, true),
  ('INS_NAVI', 'Navi General Insurance', 'insurance', 'insurer', 68, true),
  ('INS_PROTEC', 'ProTec General Insurance', 'insurance', 'insurer', 69, true),
  ('INS_NARAYANA', 'Narayana Health Insurance', 'insurance', 'insurer', 70, true),
  ('INS_GALAXY', 'Galaxy Health Insurance', 'insurance', 'insurer', 71, true),
  ('INS_PRUDENTIAL_HCL', 'Prudential HCL Health Insurance', 'insurance', 'insurer', 72, true),
  -- Corporates on credit (ClaimOne)
  ('CORP_UGVCL', 'UGVCL (Uttar Gujarat Vij Company)', 'corporate', 'corporate', 80, true),
  ('CORP_PGVCL', 'PGVCL (Paschim Gujarat Vij Company)', 'corporate', 'corporate', 81, true)
on conflict (code) do nothing;

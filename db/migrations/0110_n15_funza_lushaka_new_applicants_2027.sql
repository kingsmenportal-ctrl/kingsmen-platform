-- N15 verified Funza Lushaka 2027 new-applicant bursary, checked 2026-12-23.
-- Current official programme page states new-applicant close date 31 January 2027.
-- This is an education-funding opportunity, not an employment role.
insert into public.opportunity_source_authorities
  (authority_ref, authority_name, authority_type, base_url, sector_scope, confidence_band, active, notes)
values
  ('funza_lushaka_official', 'Department of Basic Education — Funza Lushaka Bursary Scheme', 'NATIONAL_GOVERNMENT',
   'https://www.education.gov.za/Programmes/FunzaLushaka.aspx', array['HIGHER_EDUCATION','BURSARY'], 'HIGH', true,
   'Official DBE programme page, 2027 programme notice and application-process page checked 2026-12-23. New-applicant closing date verified as 31 January 2027; returning-student deadline was 30 November 2026 and is not published as open.')
on conflict (authority_ref) do update set
  authority_name=excluded.authority_name, authority_type=excluded.authority_type,
  base_url=excluded.base_url, sector_scope=excluded.sector_scope, confidence_band=excluded.confidence_band,
  active=excluded.active, notes=excluded.notes, updated_at=now();

insert into public.opportunity_providers
  (provider_ref, provider_name, provider_type, sector, province, official_url, accreditation_status,
   source_confidence, safe_to_recommend, evidence_refs)
values
  ('provider_funza_lushaka_dbe', 'Department of Basic Education — Funza Lushaka Bursary Scheme',
   'GOVERNMENT_FUNDING_PROGRAMME', 'BURSARY', 'National',
   'https://www.education.gov.za/Programmes/FunzaLushaka.aspx', 'NOT_APPLICABLE',
   'OFFICIAL_VERIFIED', true,
   array['https://www.education.gov.za/Programmes/FunzaLushaka.aspx',
         'https://www.education.gov.za/ArchivedDocuments/ArchivedArticles/2027FunzaLushakaBursaryProgramme.aspx',
         'https://www.education.gov.za/Programmes/FunzaLushaka/FLApplicationProcess.aspx',
         'https://www.education.gov.za/FurtherStudies/Howtoapply/FundingStudies.aspx'])
on conflict (provider_ref) do update set
  provider_name=excluded.provider_name, provider_type=excluded.provider_type, sector=excluded.sector,
  province=excluded.province, official_url=excluded.official_url, accreditation_status=excluded.accreditation_status,
  source_confidence=excluded.source_confidence, safe_to_recommend=excluded.safe_to_recommend,
  evidence_refs=excluded.evidence_refs, updated_at=now();

insert into public.opportunity_programmes
  (programme_ref, provider_ref, programme_name, sector, delivery_mode, location_text, opening_status,
   source_confidence, candidate_facing_safe, exact_link, evidence_refs)
values
  ('n15_funza_lushaka_bursary_new_applicants_2027', 'provider_funza_lushaka_dbe',
   'Funza Lushaka Bursary 2027 — New Applicants', 'BURSARY',
   'Online application through South African e-Government Services', 'South Africa — public-university teacher education',
   'OPEN', 'OFFICIAL_VERIFIED', true,
   'https://www.education.gov.za/Programmes/FunzaLushaka.aspx',
   array['https://www.education.gov.za/Programmes/FunzaLushaka.aspx',
         'https://www.education.gov.za/ArchivedDocuments/ArchivedArticles/2027FunzaLushakaBursaryProgramme.aspx',
         'https://www.education.gov.za/Programmes/FunzaLushaka/FLApplicationProcess.aspx',
         'https://www.funzalushaka.doe.gov.za/Home',
         'https://www.eservices.gov.za/'])
on conflict (programme_ref) do update set
  provider_ref=excluded.provider_ref, programme_name=excluded.programme_name, sector=excluded.sector,
  delivery_mode=excluded.delivery_mode, location_text=excluded.location_text, opening_status=excluded.opening_status,
  source_confidence=excluded.source_confidence, candidate_facing_safe=excluded.candidate_facing_safe,
  exact_link=excluded.exact_link, evidence_refs=excluded.evidence_refs, updated_at=now();

insert into public.opportunity_deadlines
  (deadline_ref, programme_ref, provider_ref, deadline_type, opens_at, closes_at, deadline_status,
   source_confidence, timezone, evidence_refs)
values
  ('n15_deadline_funza_lushaka_new_applicants_2027', 'n15_funza_lushaka_bursary_new_applicants_2027',
   'provider_funza_lushaka_dbe', 'APPLICATION_CLOSE_DATE_ONLY', '2026-10-01 00:00:00+02',
   '2027-01-31 23:59:59+02', 'CONFIRMED', 'OFFICIAL_VERIFIED', 'Africa/Johannesburg',
   array['https://www.education.gov.za/Programmes/FunzaLushaka.aspx',
         'https://www.education.gov.za/ArchivedDocuments/ArchivedArticles/2027FunzaLushakaBursaryProgramme.aspx',
         'https://www.funzalushaka.doe.gov.za/Home',
         'Official sources give the date but no closing clock time; 23:59:59 is a Kingsmen date-only storage convention, not a provider-stated time.'])
on conflict (deadline_ref) do update set
  programme_ref=excluded.programme_ref, provider_ref=excluded.provider_ref, deadline_type=excluded.deadline_type,
  opens_at=excluded.opens_at, closes_at=excluded.closes_at, deadline_status=excluded.deadline_status,
  source_confidence=excluded.source_confidence, timezone=excluded.timezone, evidence_refs=excluded.evidence_refs;

insert into public.opportunity_eligibility_rules
  (rule_ref, programme_ref, provider_ref, rule_type, rule_text, source_confidence, evidence_refs, review_required)
values
  ('n15_rule_funza_age_2027', 'n15_funza_lushaka_bursary_new_applicants_2027', 'provider_funza_lushaka_dbe',
   'AGE_REQUIREMENT',
   'The current Department of Basic Education application-process page states that first-time applicants must be 30 years old or younger. This listing is for new applicants only; returning-bursar reapplications closed on 30 November 2026.',
   'OFFICIAL_VERIFIED',
   array['https://www.education.gov.za/Programmes/FunzaLushaka/FLApplicationProcess.aspx',
         'https://www.education.gov.za/Programmes/FunzaLushaka.aspx'], false),
  ('n15_rule_funza_academic_priority_2027', 'n15_funza_lushaka_bursary_new_applicants_2027', 'provider_funza_lushaka_dbe',
   'ACADEMIC_AND_SUBJECT_PRIORITY',
   'The official 2027 notice describes the scheme as targeted at youth below age 30 who passed Grade 12/matric with a bachelor''s pass or otherwise meet university-entry requirements. Applicants must pursue teacher education aligned to the official priority areas, including STEM, South African Indigenous languages and other identified education-sector shortages. Confirm the specific phase, subject priorities and current admission requirements from the official 2027 materials before applying.',
   'OFFICIAL_VERIFIED',
   array['https://www.education.gov.za/ArchivedDocuments/ArchivedArticles/2027FunzaLushakaBursaryProgramme.aspx',
         'https://www.education.gov.za/Programmes/FunzaLushaka.aspx',
         'https://www.education.gov.za/Portals/0/Documents/Publications/Funza%20Lushaka/2027%20National%20FLBP%20Priority%20Areas.pdf?ver=2026-10-06-091300-887'], false),
  ('n15_rule_funza_service_obligation_2027', 'n15_funza_lushaka_bursary_new_applicants_2027', 'provider_funza_lushaka_dbe',
   'SERVICE_OBLIGATION',
   'The Department states that this is a full-cost bursary for teacher education, covering tuition and specified living/study costs. Bursary recipients are required to teach at a public school for the same number of years that they received the bursary. Applicants must read and accept the official terms.',
   'OFFICIAL_VERIFIED',
   array['https://www.education.gov.za/Programmes/FunzaLushaka.aspx',
         'https://www.education.gov.za/FurtherStudies/Howtoapply/FundingStudies.aspx'], false),
  ('n15_rule_funza_application_route_2027', 'n15_funza_lushaka_bursary_new_applicants_2027', 'provider_funza_lushaka_dbe',
   'APPLICATION_ROUTE',
   'Apply through the official e-Services portal: register or sign in, select the Funza Lushaka Bursary Scheme and follow the 2027 new-applicant workflow. The official programme page says the new-applicant closing date is 31 January 2027. The bursary is subject to screening and selection; Kingsmen has not assessed an individual candidate''s eligibility and does not submit the provider application.',
   'OFFICIAL_VERIFIED',
   array['https://www.education.gov.za/Programmes/FunzaLushaka/FLApplicationProcess.aspx',
         'https://www.education.gov.za/Programmes/FunzaLushaka.aspx',
         'https://www.eservices.gov.za/'], false)
on conflict (rule_ref) do update set
  programme_ref=excluded.programme_ref, provider_ref=excluded.provider_ref, rule_type=excluded.rule_type,
  rule_text=excluded.rule_text, source_confidence=excluded.source_confidence,
  evidence_refs=excluded.evidence_refs, review_required=excluded.review_required;

insert into public.external_source_observations
  (observation_ref, authority_ref, source_url, source_title, sector, observed_claim, source_confidence,
   observation_status, observed_at, valid_until, stale_after, last_checked_at, evidence_refs, review_reason)
values
  ('n15_observation_funza_lushaka_new_applicants_2027', 'funza_lushaka_official',
   'https://www.education.gov.za/Programmes/FunzaLushaka.aspx',
   'Department of Basic Education — Funza Lushaka 2027 new-applicant programme notice',
   'BURSARY',
   'Official DBE programme page checked 2026-12-23: applications for new 2027 bursary applicants close 31 January 2027. Returning applicants closed 30 November 2026. The current application process states first-time applicants must be 30 or younger. Programme supports teacher education in identified priority areas and carries a public-school teaching service obligation.',
   'OFFICIAL_VERIFIED', 'VERIFIED', now(), '2027-01-31 23:59:59+02', now()+interval '24 hours', now(),
   array['https://www.education.gov.za/Programmes/FunzaLushaka.aspx',
         'https://www.education.gov.za/ArchivedDocuments/ArchivedArticles/2027FunzaLushakaBursaryProgramme.aspx',
         'https://www.education.gov.za/Programmes/FunzaLushaka/FLApplicationProcess.aspx',
         'https://www.education.gov.za/FurtherStudies/Howtoapply/FundingStudies.aspx'], null)
on conflict (observation_ref) do update set
  authority_ref=excluded.authority_ref, source_url=excluded.source_url, source_title=excluded.source_title,
  sector=excluded.sector, observed_claim=excluded.observed_claim, source_confidence=excluded.source_confidence,
  observation_status=excluded.observation_status, observed_at=excluded.observed_at, valid_until=excluded.valid_until,
  stale_after=excluded.stale_after, last_checked_at=excluded.last_checked_at,
  evidence_refs=excluded.evidence_refs, review_reason=excluded.review_reason;

do $$
begin
  if not exists (select 1 from public.opportunity_programmes where programme_ref='n15_funza_lushaka_bursary_new_applicants_2027' and opening_status='OPEN' and candidate_facing_safe)
     or not exists (select 1 from public.opportunity_deadlines where deadline_ref='n15_deadline_funza_lushaka_new_applicants_2027' and deadline_status='CONFIRMED' and closes_at > now())
     or not exists (select 1 from public.external_source_observations where observation_ref='n15_observation_funza_lushaka_new_applicants_2027' and observation_status='VERIFIED' and stale_after>now()) then
    raise exception 'N15 Funza Lushaka source/eligibility/deadline postcondition failed';
  end if;
end $$;

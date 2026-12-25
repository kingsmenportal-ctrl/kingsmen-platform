-- N15 source-backed opportunity records, checked 2026-12-23.
-- Evidence is restricted to official South African government/institution sources.
-- Exact openings are not inferred from provider directory rows.
-- Observation freshness is 24 hours; candidate-facing recommendations still require
-- a separately authorised identity link and an approved, human-reviewed candidate match.

insert into public.opportunity_source_authorities
  (authority_ref, authority_name, authority_type, base_url, sector_scope, confidence_band, active, notes)
values
  ('treasury_official_recruitment', 'National Treasury / DPSA official recruitment sources', 'GOVERNMENT_EMPLOYMENT',
   'https://erecruitment.treasury.gov.za/eRecruitment', array['EMPLOYMENT','INTERNSHIP'], 'HIGH', true,
   'Official National Treasury e-Recruitment link corroborated by DPSA Public Service Vacancy Circular 44 of 2026; manual source check 2026-12-23.'),
  ('wced_education_vacancies', 'Western Cape Education Department official vacancies', 'PROVINCIAL_GOVERNMENT',
   'https://www.westerncape.gov.za/education/vacancies', array['INTERNSHIP','EMPLOYMENT'], 'HIGH', true,
   'Official WCED vacancy listing and Graduate Internship Programme 2027 PDF checked 2026-12-23.'),
  ('tourism_free_state_youth_programme', 'Department of Tourism / Free State tourism graduate recruitment', 'NATIONAL_GOVERNMENT',
   'https://www.tourism.gov.za/AboutNDT/Publications/Free%20State%20Tourism%20Graduation%20%20Recruitment%20Programme%202026.pdf', array['INTERNSHIP','EMPLOYMENT'], 'HIGH', true,
   'Official Department of Tourism programme advert PDF checked 2026-12-23.'),
  ('unisa_undergraduate_admissions', 'University of South Africa undergraduate admissions', 'PUBLIC_UNIVERSITY',
   'https://www.unisa.ac.za/sites/corporate/default/Apply-for%20admission/Undergraduate-qualifications', array['UNIVERSITY','HIGHER_EDUCATION'], 'HIGH', true,
   'Official Unisa undergraduate qualifications page checked 2026-12-23; limited-qualification intake date is announced but no close date was found.')
on conflict (authority_ref) do update set
  authority_name = excluded.authority_name,
  authority_type = excluded.authority_type,
  base_url = excluded.base_url,
  sector_scope = excluded.sector_scope,
  confidence_band = excluded.confidence_band,
  active = excluded.active,
  notes = excluded.notes,
  updated_at = now();

insert into public.opportunity_providers
  (provider_ref, provider_name, provider_type, sector, province, official_url, accreditation_status,
   source_confidence, safe_to_recommend, evidence_refs)
values
  ('provider_national_treasury', 'National Treasury', 'GOVERNMENT_EMPLOYER', 'EMPLOYMENT', 'Gauteng',
   'https://erecruitment.treasury.gov.za/eRecruitment', 'NOT_APPLICABLE', 'OFFICIAL_VERIFIED', true,
   array['https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/PSV%20CIRCULAR%2044%20of%202026.pdf']),
  ('provider_wced', 'Western Cape Education Department', 'PROVINCIAL_GOVERNMENT', 'INTERNSHIP', 'Western Cape',
   'https://www.westerncape.gov.za/education/vacancies', 'NOT_APPLICABLE', 'OFFICIAL_VERIFIED', true,
   array['https://www.westerncape.gov.za/education/vacancies',
         'https://www.westerncape.gov.za/education/files/wcg-blob-files?file=2026-12/advert-graduate-internship-programme-2027-4-dec-2026.pdf&type=file']),
  ('provider_tourism_free_state', 'Department of Tourism — Free State Graduate Recruitment Programme', 'NATIONAL_GOVERNMENT', 'INTERNSHIP', 'Free State',
   'https://www.tourism.gov.za/AboutNDT/Publications/Free%20State%20Tourism%20Graduation%20%20Recruitment%20Programme%202026.pdf', 'NOT_APPLICABLE', 'OFFICIAL_VERIFIED', true,
   array['https://www.tourism.gov.za/AboutNDT/Publications/Free%20State%20Tourism%20Graduation%20%20Recruitment%20Programme%202026.pdf']),
  ('provider_unisa', 'University of South Africa (Unisa)', 'PUBLIC_UNIVERSITY', 'UNIVERSITY', 'National',
   'https://www.unisa.ac.za/sites/corporate/default/Apply-for%20admission/Undergraduate-qualifications', 'NEEDS_REVIEW', 'OFFICIAL_VERIFIED', false,
   array['https://www.unisa.ac.za/sites/corporate/default/Apply-for%20admission/Undergraduate-qualifications'])
on conflict (provider_ref) do update set
  provider_name = excluded.provider_name,
  provider_type = excluded.provider_type,
  sector = excluded.sector,
  province = excluded.province,
  official_url = excluded.official_url,
  accreditation_status = excluded.accreditation_status,
  source_confidence = excluded.source_confidence,
  safe_to_recommend = excluded.safe_to_recommend,
  evidence_refs = excluded.evidence_refs,
  updated_at = now();

insert into public.opportunity_programmes
  (programme_ref, provider_ref, programme_name, sector, delivery_mode, location_text, opening_status,
   source_confidence, candidate_facing_safe, exact_link, evidence_refs)
values
  ('n15_wced_graduate_internship_2027', 'provider_wced',
   'WCED Graduate Internship Programme 2027 (2027/2028–2028/2029)', 'INTERNSHIP',
   'On-site / district placement as specified by official advert', 'Western Cape, South Africa',
   'OPEN', 'OFFICIAL_VERIFIED', true,
   'https://www.westerncape.gov.za/education/files/wcg-blob-files?file=2026-12/advert-graduate-internship-programme-2027-4-dec-2026.pdf&type=file',
   array['https://www.westerncape.gov.za/education/vacancies',
         'https://www.westerncape.gov.za/education/files/wcg-blob-files?file=2026-12/advert-graduate-internship-programme-2027-4-dec-2026.pdf&type=file',
         'https://forms.gle/6tULWTEzBss8WtS19']),
  ('n15_tourism_free_state_graduate_recruitment_2026_2027', 'provider_tourism_free_state',
   'Tourism Graduate Recruitment Programme 2026/2027 — Free State', 'INTERNSHIP',
   '12-month programme', 'Free State, South Africa',
   'OPEN', 'OFFICIAL_VERIFIED', true,
   'https://www.tourism.gov.za/AboutNDT/Publications/Free%20State%20Tourism%20Graduation%20%20Recruitment%20Programme%202026.pdf',
   array['https://www.tourism.gov.za/AboutNDT/Publications/Free%20State%20Tourism%20Graduation%20%20Recruitment%20Programme%202026.pdf',
         'https://sayouth.mobi/']),
  ('n15_national_treasury_internship_2027', 'provider_national_treasury',
   'National Treasury Internship Programme (24-month programme; 2027–2029)', 'INTERNSHIP',
   '24 months', 'South Africa; location/placement must be confirmed in the official recruitment portal',
   'MANUAL_CHECK_REQUIRED', 'OFFICIAL_VERIFIED', false,
   'https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/PSV%20CIRCULAR%2044%20of%202026.pdf',
   array['https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/PSV%20CIRCULAR%2044%20of%202026.pdf',
         'https://erecruitment.treasury.gov.za/eRecruitment']),
  ('n15_unisa_limited_undergraduate_intake_2027', 'provider_unisa',
   'Unisa 2027 undergraduate applications — limited qualifications', 'UNIVERSITY',
   'Distance / programme-specific modes as published by Unisa', 'South Africa',
   'UPCOMING', 'OFFICIAL_VERIFIED', false,
   'https://www.unisa.ac.za/sites/corporate/default/Apply-for%20admission/Undergraduate-qualifications',
   array['https://www.unisa.ac.za/sites/corporate/default/Apply-for%20admission/Undergraduate-qualifications'])
on conflict (programme_ref) do update set
  provider_ref = excluded.provider_ref,
  programme_name = excluded.programme_name,
  sector = excluded.sector,
  delivery_mode = excluded.delivery_mode,
  location_text = excluded.location_text,
  opening_status = excluded.opening_status,
  source_confidence = excluded.source_confidence,
  candidate_facing_safe = excluded.candidate_facing_safe,
  exact_link = excluded.exact_link,
  evidence_refs = excluded.evidence_refs,
  updated_at = now();

insert into public.opportunity_deadlines
  (deadline_ref, programme_ref, provider_ref, deadline_type, opens_at, closes_at, deadline_status,
   source_confidence, timezone, evidence_refs)
values
  ('n15_deadline_wced_graduate_internship_2027', 'n15_wced_graduate_internship_2027', 'provider_wced',
   'APPLICATION_CLOSE', null, '2027-01-22 23:59:00+02', 'CONFIRMED', 'OFFICIAL_VERIFIED', 'Africa/Johannesburg',
   array['https://www.westerncape.gov.za/education/vacancies',
         'https://www.westerncape.gov.za/education/files/wcg-blob-files?file=2026-12/advert-graduate-internship-programme-2027-4-dec-2026.pdf&type=file']),
  ('n15_deadline_tourism_free_state_graduate_recruitment_2026_2027', 'n15_tourism_free_state_graduate_recruitment_2026_2027',
   'provider_tourism_free_state', 'APPLICATION_CLOSE_DATE_ONLY', null, '2027-01-20 23:59:59+02', 'CONFIRMED',
   'OFFICIAL_VERIFIED', 'Africa/Johannesburg',
   array['https://www.tourism.gov.za/AboutNDT/Publications/Free%20State%20Tourism%20Graduation%20%20Recruitment%20Programme%202026.pdf',
         'The official advert states 20 January 2027 but does not specify a clock time; 23:59:59 is a Kingsmen end-of-day storage convention, not a provider-stated time.']),
  ('n15_deadline_national_treasury_internship_2027', 'n15_national_treasury_internship_2027', 'provider_national_treasury',
   'APPLICATION_CLOSE', null, '2027-01-15 12:00:00+02', 'CONFIRMED', 'OFFICIAL_VERIFIED', 'Africa/Johannesburg',
   array['https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/PSV%20CIRCULAR%2044%20of%202026.pdf',
         'DPSA Circular 44 of 2026, page 183: 15 January 2027 at 12:00 midday.']),
  ('n15_deadline_unisa_limited_undergraduate_intake_2027', 'n15_unisa_limited_undergraduate_intake_2027', 'provider_unisa',
   'APPLICATION_CLOSE_DATE', '2027-01-04 00:00:00+02', null, 'UNKNOWN', 'OFFICIAL_VERIFIED', 'Africa/Johannesburg',
   array['https://www.unisa.ac.za/sites/corporate/default/Apply-for%20admission/Undergraduate-qualifications',
         'The official page announces a 4 January 2027 opening for limited qualifications but no closing date was confirmed; not candidate-recommendation eligible.'])
on conflict (deadline_ref) do update set
  programme_ref = excluded.programme_ref,
  provider_ref = excluded.provider_ref,
  deadline_type = excluded.deadline_type,
  opens_at = excluded.opens_at,
  closes_at = excluded.closes_at,
  deadline_status = excluded.deadline_status,
  source_confidence = excluded.source_confidence,
  timezone = excluded.timezone,
  evidence_refs = excluded.evidence_refs;

insert into public.opportunity_eligibility_rules
  (rule_ref, programme_ref, provider_ref, rule_type, rule_text, source_confidence, evidence_refs, review_required)
values
  ('n15_rule_wced_age_and_youth_2027', 'n15_wced_graduate_internship_2027', 'provider_wced',
   'AGE_AND_PROGRAMME_CONDITION',
   'Official advert describes a youth programme focusing on applicants up to 34 years of age; applicants who previously benefited from the Graduate Internship Programme will not be considered.',
   'OFFICIAL_VERIFIED',
   array['https://www.westerncape.gov.za/education/files/wcg-blob-files?file=2026-12/advert-graduate-internship-programme-2027-4-dec-2026.pdf&type=file'], false),
  ('n15_rule_wced_qualification_2027', 'n15_wced_graduate_internship_2027', 'provider_wced',
   'QUALIFICATION',
   'Three-year diploma or degree at NQF 6/7 in a field listed in the official advert (including financial management, accounting, HR, industrial psychology, public management/administration, communication, internal audit, taxation, management, data science/statistics or IT); or a three- or four-year NQF 8 degree in Psychology or Social Work. Vacancy/district-specific fields apply.',
   'OFFICIAL_VERIFIED',
   array['https://www.westerncape.gov.za/education/files/wcg-blob-files?file=2026-12/advert-graduate-internship-programme-2027-4-dec-2026.pdf&type=file'], false),
  ('n15_rule_wced_application_documents_2027', 'n15_wced_graduate_internship_2027', 'provider_wced',
   'APPLICATION_REQUIREMENT',
   'The official advert requires CV, completed Z83, certified relevant qualification, South African ID, certified academic results and matric certificate. It says certified copies must be no older than six months. Apply using the link in the advert; late or incomplete applications may not be considered.',
   'OFFICIAL_VERIFIED',
   array['https://www.westerncape.gov.za/education/files/wcg-blob-files?file=2026-12/advert-graduate-internship-programme-2027-4-dec-2026.pdf&type=file',
         'https://forms.gle/6tULWTEzBss8WtS19'], false),
  ('n15_rule_tourism_citizenship_age_location_2026_2027', 'n15_tourism_free_state_graduate_recruitment_2026_2027', 'provider_tourism_free_state',
   'ELIGIBILITY',
   'Official advert: South African citizens aged 18–35 who are unemployed and based in the Free State. Persons with disabilities are encouraged to apply.',
   'OFFICIAL_VERIFIED',
   array['https://www.tourism.gov.za/AboutNDT/Publications/Free%20State%20Tourism%20Graduation%20%20Recruitment%20Programme%202026.pdf'], false),
  ('n15_rule_tourism_qualification_2026_2027', 'n15_tourism_free_state_graduate_recruitment_2026_2027', 'provider_tourism_free_state',
   'QUALIFICATION',
   'Official advert: degree, national diploma or N6 qualification in tourism, hospitality, travel, marketing or conservation. Applicants must be able to work flexible hours including weekends/public holidays. Submit certified ID, certified qualifications and proof of residence, and declare previous participation in Department learnership/skills programmes.',
   'OFFICIAL_VERIFIED',
   array['https://www.tourism.gov.za/AboutNDT/Publications/Free%20State%20Tourism%20Graduation%20%20Recruitment%20Programme%202026.pdf'], false),
  ('n15_rule_tourism_apply_route_2026_2027', 'n15_tourism_free_state_graduate_recruitment_2026_2027', 'provider_tourism_free_state',
   'APPLICATION_ROUTE',
   'The official PDF instructs applicants to register or log in at https://sayouth.mobi/ and search for “Internship” if the relevant opportunity is not shown. The source PDF is the authoritative advert; it does not supply a unique direct URL for this specific application.',
   'OFFICIAL_VERIFIED',
   array['https://www.tourism.gov.za/AboutNDT/Publications/Free%20State%20Tourism%20Graduation%20%20Recruitment%20Programme%202026.pdf',
         'https://sayouth.mobi/'], false),
  ('n15_rule_treasury_manual_eligibility_2027', 'n15_national_treasury_internship_2027', 'provider_national_treasury',
   'ELIGIBILITY_REVIEW_REQUIRED',
   'The official circular confirms a 24-month internship programme running 1 April 2027–31 March 2029, applications through National Treasury e-Recruitment, and a closing date of 15 January 2027 at 12:00 midday. The circular also contains post-specific requirements adjacent to the programme details; exact internship-track eligibility has not been reconciled to a standalone programme advert. Keep this record out of candidate-facing recommendations pending manual role/eligibility review.',
   'OFFICIAL_VERIFIED',
   array['https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/PSV%20CIRCULAR%2044%20of%202026.pdf',
         'https://erecruitment.treasury.gov.za/eRecruitment'], true),
  ('n15_rule_unisa_close_date_unknown_2027', 'n15_unisa_limited_undergraduate_intake_2027', 'provider_unisa',
   'DEADLINE_REVIEW_REQUIRED',
   'The official Unisa page states applications for limited undergraduate qualifications open 4 January 2027. A closing date was not confirmed during this source check. This record is upcoming, must not be represented as open, and must not be recommended until the applicable qualification and closing date are confirmed.',
   'OFFICIAL_VERIFIED',
   array['https://www.unisa.ac.za/sites/corporate/default/Apply-for%20admission/Undergraduate-qualifications'], true)
on conflict (rule_ref) do update set
  programme_ref = excluded.programme_ref,
  provider_ref = excluded.provider_ref,
  rule_type = excluded.rule_type,
  rule_text = excluded.rule_text,
  source_confidence = excluded.source_confidence,
  evidence_refs = excluded.evidence_refs,
  review_required = excluded.review_required;

insert into public.external_source_observations
  (observation_ref, authority_ref, source_url, source_title, sector, observed_claim, source_confidence,
   observation_status, observed_at, valid_until, stale_after, last_checked_at, evidence_refs, review_reason)
values
  ('n15_observation_wced_internship_2027', 'wced_education_vacancies',
   'https://www.westerncape.gov.za/education/files/wcg-blob-files?file=2026-12/advert-graduate-internship-programme-2027-4-dec-2026.pdf&type=file',
   'WCED Graduate Internship Programme 2027 official advert',
   'INTERNSHIP',
   'Official WCED advert checked 2026-12-23. Programme period 2027/2028–2028/2029, 24 months, closing date midnight (23:59) on 22 January 2027. Qualification fields, age focus, prior-beneficiary exclusion and required documents are transcribed into linked eligibility rules.',
   'OFFICIAL_VERIFIED', 'VERIFIED', now(), '2027-01-22 23:59:00+02', now() + interval '24 hours', now(),
   array['https://www.westerncape.gov.za/education/vacancies',
         'https://www.westerncape.gov.za/education/files/wcg-blob-files?file=2026-12/advert-graduate-internship-programme-2027-4-dec-2026.pdf&type=file',
         'https://forms.gle/6tULWTEzBss8WtS19'], null),
  ('n15_observation_tourism_free_state_2026_2027', 'tourism_free_state_youth_programme',
   'https://www.tourism.gov.za/AboutNDT/Publications/Free%20State%20Tourism%20Graduation%20%20Recruitment%20Programme%202026.pdf',
   'Department of Tourism — Free State Graduate Recruitment Programme 2026/2027 official advert',
   'INTERNSHIP',
   'Official Department of Tourism advert checked 2026-12-23. Applications are open in the Free State; closing date is 20 January 2027; 12-month contract; R300/day stipend. Eligibility conditions are recorded separately. Source specifies a closing date, not a clock time.',
   'OFFICIAL_VERIFIED', 'VERIFIED', now(), '2027-01-20 23:59:59+02', now() + interval '24 hours', now(),
   array['https://www.tourism.gov.za/AboutNDT/Publications/Free%20State%20Tourism%20Graduation%20%20Recruitment%20Programme%202026.pdf',
         'https://sayouth.mobi/'], null),
  ('n15_observation_national_treasury_internship_2027', 'treasury_official_recruitment',
   'https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/PSV%20CIRCULAR%2044%20of%202026.pdf',
   'DPSA Public Service Vacancy Circular 44 of 2026 — National Treasury programme details',
   'INTERNSHIP',
   'Official DPSA Circular 44 of 2026 checked 2026-12-23. It states the National Treasury internship programme period is 1 April 2027–31 March 2029 and gives a 15 January 2027 at 12:00 midday closing date with an e-Recruitment application link. Candidate-facing eligibility publication is held pending manual reconciliation of the exact programme/role conditions.',
   'OFFICIAL_VERIFIED', 'VERIFIED', now(), '2027-01-15 12:00:00+02', now() + interval '24 hours', now(),
   array['https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/PSV%20CIRCULAR%2044%20of%202026.pdf',
         'https://erecruitment.treasury.gov.za/eRecruitment'], 'Candidate-facing publication held; source content is verified but role-specific eligibility needs manual review.'),
  ('n15_observation_unisa_limited_undergraduate_2027', 'unisa_undergraduate_admissions',
   'https://www.unisa.ac.za/sites/corporate/default/Apply-for%20admission/Undergraduate-qualifications',
   'Unisa official undergraduate qualifications / admission information',
   'UNIVERSITY',
   'Official Unisa page checked 2026-12-23 states applications for limited undergraduate qualifications open 4 January 2027. Closing date and applicable qualification list were not fully confirmed in this check, so no opening or eligibility claim is published.',
   'OFFICIAL_VERIFIED', 'VERIFIED', now(), null, now() + interval '24 hours', now(),
   array['https://www.unisa.ac.za/sites/corporate/default/Apply-for%20admission/Undergraduate-qualifications'],
   'Upcoming only; close date and qualification-level availability need current official confirmation.')
on conflict (observation_ref) do update set
  authority_ref = excluded.authority_ref,
  source_url = excluded.source_url,
  source_title = excluded.source_title,
  sector = excluded.sector,
  observed_claim = excluded.observed_claim,
  source_confidence = excluded.source_confidence,
  observation_status = excluded.observation_status,
  observed_at = excluded.observed_at,
  valid_until = excluded.valid_until,
  stale_after = excluded.stale_after,
  last_checked_at = excluded.last_checked_at,
  evidence_refs = excluded.evidence_refs,
  review_reason = excluded.review_reason;

-- Postcondition guard: only two records are immediately candidate-publication-safe.
do $$
declare
  v_programmes integer;
  v_safe_open integer;
  v_observations integer;
begin
  select count(*) into v_programmes from public.opportunity_programmes
    where programme_ref in ('n15_wced_graduate_internship_2027',
      'n15_tourism_free_state_graduate_recruitment_2026_2027',
      'n15_national_treasury_internship_2027',
      'n15_unisa_limited_undergraduate_intake_2027');
  select count(*) into v_safe_open from public.opportunity_programmes
    where programme_ref in ('n15_wced_graduate_internship_2027',
      'n15_tourism_free_state_graduate_recruitment_2026_2027')
      and opening_status = 'OPEN' and candidate_facing_safe = true;
  select count(*) into v_observations from public.external_source_observations
    where observation_ref in ('n15_observation_wced_internship_2027',
      'n15_observation_tourism_free_state_2026_2027',
      'n15_observation_national_treasury_internship_2027',
      'n15_observation_unisa_limited_undergraduate_2027')
      and observation_status = 'VERIFIED' and source_confidence = 'OFFICIAL_VERIFIED';
  if v_programmes <> 4 or v_safe_open <> 2 or v_observations <> 4 then
    raise exception 'N15 seed postcondition failed: programmes %, safe_open %, observations %',
      v_programmes, v_safe_open, v_observations;
  end if;
end $$;

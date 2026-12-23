-- N15 current opportunity expansion, checked 2026-12-23.
-- A verified, live West Wits learnership is candidate-safe because the first-party page
-- supplies the deadline, required qualifications, local-residency restriction and route.
-- UMP postgraduate and CJC Ellis Park are source-backed but stay blocked pending programme-
-- specific availability/eligibility review. Mpumalanga promotional educator posts stay blocked
-- because the linked notice points to a separate role list and serving-educator priority applies.
-- No apprenticeship vacancy is promoted: the current official Rheinmetall job URL redirects
-- to the generic global vacancy portal and does not verify the specific South African listing.

insert into public.opportunity_source_authorities
  (authority_ref, authority_name, authority_type, base_url, sector_scope, confidence_band, active, notes)
values
  ('west_wits_mining_official', 'West Wits Mining — official learnership programme listing', 'PRIVATE_EMPLOYER',
   'https://westwitsmining.com/learnership-programme', array['LEARNERSHIP','SETA'], 'HIGH', true,
   'First-party employer page checked 2026-12-23. 2027 programme lists four trade streams, eligibility, required documents, submission route and closing date 31 January 2027. Training-centre accreditation has not been independently asserted.'),
  ('ump_admissions_official', 'University of Mpumalanga — official admissions', 'PUBLIC_UNIVERSITY',
   'https://www.ump.ac.za/Study-with-us/Application-Process/Online-Applications', array['UNIVERSITY','HIGHER_EDUCATION'], 'HIGH', true,
   'First-party 2027 admissions page checked 2026-12-23. Honours, postgraduate diplomas, masters and doctoral applications close 30 January 2027. Specific programme availability and requirements need review.'),
  ('cjc_tvet_official', 'Central Johannesburg TVET College — official admissions notices', 'PUBLIC_TVET_COLLEGE',
   'https://cjc.edu.za/2027-applications-are-now-opened-ellis-park-campus/', array['TVET'], 'HIGH', true,
   'First-party page title announces 2027 applications for Ellis Park Campus; the fetched body did not expose a complete programme list or deadline. Keep the programme blocked pending a specific intake review.'),
  ('mpumalanga_education_vacancies_official', 'Mpumalanga Provincial Government — Department of Education vacancies', 'PROVINCIAL_GOVERNMENT',
   'https://mpeducation.mpg.gov.za/PF/Vacancies/2026/Notice%20NOVEMBER%202026%20OPEN%20VACANCY%20LIST%20NOTICE.pdf',
   array['EMPLOYMENT'], 'HIGH', true,
   'Official notice checked 2026-12-23: November 2026 Open Vacancy List covers promotional educator posts. Notice lists 14 January 2027 at 15:00 as closing date; exact posts and eligibility remain to be reconciled.')
on conflict (authority_ref) do update set
  authority_name=excluded.authority_name, authority_type=excluded.authority_type, base_url=excluded.base_url,
  sector_scope=excluded.sector_scope, confidence_band=excluded.confidence_band, active=excluded.active,
  notes=excluded.notes, updated_at=now();

insert into public.opportunity_providers
  (provider_ref, provider_name, provider_type, sector, province, official_url, accreditation_status,
   source_confidence, safe_to_recommend, evidence_refs)
values
  ('provider_west_wits_mining', 'West Wits Mining', 'PRIVATE_EMPLOYER', 'LEARNERSHIP', 'Gauteng',
   'https://westwitsmining.com/learnership-programme', 'NEEDS_REVIEW', 'OFFICIAL_VERIFIED', true,
   array['https://westwitsmining.com/learnership-programme']),
  ('provider_ump', 'University of Mpumalanga', 'PUBLIC_UNIVERSITY', 'UNIVERSITY', 'Mpumalanga',
   'https://www.ump.ac.za/Study-with-us/Application-Process/Online-Applications', 'OFFICIAL_VERIFIED',
   'OFFICIAL_VERIFIED', true,
   array['https://www.ump.ac.za/Study-with-us/Application-Process/Online-Applications']),
  ('provider_cjc_tvet', 'Central Johannesburg TVET College', 'PUBLIC_TVET_COLLEGE', 'TVET', 'Gauteng',
   'https://cjc.edu.za/2027-applications-are-now-opened-ellis-park-campus/', 'OFFICIAL_VERIFIED',
   'OFFICIAL_VERIFIED', true,
   array['https://cjc.edu.za/2027-applications-are-now-opened-ellis-park-campus/']),
  ('provider_mpumalanga_education', 'Mpumalanga Department of Education', 'PROVINCIAL_GOVERNMENT', 'EMPLOYMENT', 'Mpumalanga',
   'https://mpeducation.mpg.gov.za/PF/Vacancies/2026/Notice%20NOVEMBER%202026%20OPEN%20VACANCY%20LIST%20NOTICE.pdf',
   'NOT_APPLICABLE', 'OFFICIAL_VERIFIED', true,
   array['https://mpeducation.mpg.gov.za/PF/Vacancies/2026/Notice%20NOVEMBER%202026%20OPEN%20VACANCY%20LIST%20NOTICE.pdf'])
on conflict (provider_ref) do update set
  provider_name=excluded.provider_name, provider_type=excluded.provider_type, sector=excluded.sector,
  province=excluded.province, official_url=excluded.official_url, accreditation_status=excluded.accreditation_status,
  source_confidence=excluded.source_confidence, safe_to_recommend=excluded.safe_to_recommend,
  evidence_refs=excluded.evidence_refs, updated_at=now();

insert into public.opportunity_programmes
  (programme_ref, provider_ref, programme_name, sector, delivery_mode, location_text, opening_status,
   source_confidence, candidate_facing_safe, exact_link, evidence_refs)
values
  ('n15_west_wits_mining_learnership_2027', 'provider_west_wits_mining',
   'West Wits Mining Learnership Programme 2027 — Four Engineering Trades', 'LEARNERSHIP',
   'Full-time; 36-month structured workplace and training-centre programme',
   'City of Johannesburg regions C and D, Gauteng; eligible local-community residency required. Preference to wards 40, 41, 42, 43, 44, 45, 49, 70 and 127.',
   'OPEN', 'OFFICIAL_VERIFIED', true,
   'https://westwitsmining.com/learnership-programme',
   array['https://westwitsmining.com/learnership-programme']),
  ('n15_ump_postgraduate_admissions_2027', 'provider_ump',
   'University of Mpumalanga 2027 Postgraduate Admissions Window — Programme Review Required', 'UNIVERSITY',
   'Online application; maximum of two academic programme choices per official application instructions',
   'University of Mpumalanga, Mpumalanga, South Africa',
   'MANUAL_CHECK_REQUIRED', 'OFFICIAL_VERIFIED', false,
   'https://www.ump.ac.za/Study-with-us/Application-Process/Online-Applications',
   array['https://www.ump.ac.za/Study-with-us/Application-Process/Online-Applications']),
  ('n15_cjc_ellis_park_applications_2027', 'provider_cjc_tvet',
   'Central Johannesburg TVET College — 2027 Ellis Park Campus Application Notice (Review Required)', 'TVET',
   'Application route and programme list must be confirmed from the official intake instructions',
   'Ellis Park Campus, Johannesburg, Gauteng',
   'MANUAL_CHECK_REQUIRED', 'OFFICIAL_VERIFIED', false,
   'https://cjc.edu.za/2027-applications-are-now-opened-ellis-park-campus/',
   array['https://cjc.edu.za/2027-applications-are-now-opened-ellis-park-campus/']),
  ('n15_mpumalanga_educator_vacancies_2026_11', 'provider_mpumalanga_education',
   'Mpumalanga Education November 2026 Promotional Educator Vacancy List — Role Review Required', 'EMPLOYER',
   'Department-specific application route; district address and form requirements apply',
   'Mpumalanga, South Africa; district-specific posts',
   'MANUAL_CHECK_REQUIRED', 'OFFICIAL_VERIFIED', false,
   'https://mpeducation.mpg.gov.za/PF/Vacancies/2026/Notice%20NOVEMBER%202026%20OPEN%20VACANCY%20LIST%20NOTICE.pdf',
   array['https://mpeducation.mpg.gov.za/PF/Vacancies/2026/Notice%20NOVEMBER%202026%20OPEN%20VACANCY%20LIST%20NOTICE.pdf'])
on conflict (programme_ref) do update set
  provider_ref=excluded.provider_ref, programme_name=excluded.programme_name, sector=excluded.sector,
  delivery_mode=excluded.delivery_mode, location_text=excluded.location_text, opening_status=excluded.opening_status,
  source_confidence=excluded.source_confidence, candidate_facing_safe=excluded.candidate_facing_safe,
  exact_link=excluded.exact_link, evidence_refs=excluded.evidence_refs, updated_at=now();

insert into public.opportunity_deadlines
  (deadline_ref, programme_ref, provider_ref, deadline_type, opens_at, closes_at, deadline_status,
   source_confidence, timezone, evidence_refs)
values
  ('n15_deadline_west_wits_mining_learnership_2027', 'n15_west_wits_mining_learnership_2027',
   'provider_west_wits_mining', 'APPLICATION_CLOSE_DATE_ONLY', null, '2027-01-31 23:59:59+02',
   'CONFIRMED', 'OFFICIAL_VERIFIED', 'Africa/Johannesburg',
   array['https://westwitsmining.com/learnership-programme',
         'The official employer page states 31 January 2027 but no clock time; 23:59:59 is the Kingsmen date-only storage convention, not provider-stated time.']),
  ('n15_deadline_ump_postgraduate_admissions_2027', 'n15_ump_postgraduate_admissions_2027',
   'provider_ump', 'APPLICATION_CLOSE_DATE_ONLY', '2026-06-01 00:00:00+02', '2027-01-30 23:59:59+02',
   'CONFIRMED', 'OFFICIAL_VERIFIED', 'Africa/Johannesburg',
   array['https://www.ump.ac.za/Study-with-us/Application-Process/Online-Applications',
         'The official page lists Honours, PGDip, Masters and Doctoral closing date as 30 January 2027; 23:59:59 is a Kingsmen date-only storage convention.']),
  ('n15_deadline_cjc_ellis_park_applications_2027', 'n15_cjc_ellis_park_applications_2027',
   'provider_cjc_tvet', 'APPLICATION_CLOSE_UNKNOWN', null, null,
   'UNKNOWN', 'OFFICIAL_VERIFIED', 'Africa/Johannesburg',
   array['https://cjc.edu.za/2027-applications-are-now-opened-ellis-park-campus/',
         'Official announcement title states applications are open for the 2027 Ellis Park Campus intake, but no exact deadline could be confirmed from the current page.']),
  ('n15_deadline_mpumalanga_educator_vacancies_2026_11', 'n15_mpumalanga_educator_vacancies_2026_11',
   'provider_mpumalanga_education', 'APPLICATION_CLOSE', null, '2027-01-14 15:00:00+02',
   'CONFIRMED', 'OFFICIAL_VERIFIED', 'Africa/Johannesburg',
   array['https://mpeducation.mpg.gov.za/PF/Vacancies/2026/Notice%20NOVEMBER%202026%20OPEN%20VACANCY%20LIST%20NOTICE.pdf',
         'Official notice gives closing date Thursday 14 January 2027 at 15:00. The notice refers to promotional educator posts and the detailed role list requires additional review.'])
on conflict (deadline_ref) do update set
  programme_ref=excluded.programme_ref, provider_ref=excluded.provider_ref, deadline_type=excluded.deadline_type,
  opens_at=excluded.opens_at, closes_at=excluded.closes_at, deadline_status=excluded.deadline_status,
  source_confidence=excluded.source_confidence, timezone=excluded.timezone, evidence_refs=excluded.evidence_refs;

insert into public.opportunity_eligibility_rules
  (rule_ref, programme_ref, provider_ref, rule_type, rule_text, source_confidence, evidence_refs, review_required)
values
  ('n15_rule_west_wits_citizenship_residency_2027', 'n15_west_wits_mining_learnership_2027',
   'provider_west_wits_mining', 'CITIZENSHIP_AND_RESIDENCY',
   'The official employer page requires a South African citizen with valid national identification and permanent residence within the defined host/local-community operational boundaries. This is not a nationwide open-to-anyone placement; confirm local-community eligibility before applying.',
   'OFFICIAL_VERIFIED', array['https://westwitsmining.com/learnership-programme'], false),
  ('n15_rule_west_wits_education_2027', 'n15_west_wits_mining_learnership_2027',
   'provider_west_wits_mining', 'EDUCATION_AND_TRADE_SUBJECTS',
   'The official employer page requires either Grade 12 with at least 60% in Mathematics and Physical Science, OR an N2 technical qualification certificate with relevant trade subjects.',
   'OFFICIAL_VERIFIED', array['https://westwitsmining.com/learnership-programme'], false),
  ('n15_rule_west_wits_safety_fitness_2027', 'n15_west_wits_mining_learnership_2027',
   'provider_west_wits_mining', 'SAFETY_AND_MEDICAL_FITNESS',
   'The official employer page requires basic mechanical aptitude, commitment to strict physical-site safety, and medical fitness for operations. Security vetting is conducted on prospective employees.',
   'OFFICIAL_VERIFIED', array['https://westwitsmining.com/learnership-programme'], false),
  ('n15_rule_west_wits_preferred_wards_2027', 'n15_west_wits_mining_learnership_2027',
   'provider_west_wits_mining', 'PREFERRED_LOCATION',
   'The official page says preference is given to residents of municipal Wards 40, 41, 42, 43, 44, 45, 49, 70 and 127. This is a preference and not stated as an absolute exclusion criterion.',
   'OFFICIAL_VERIFIED', array['https://westwitsmining.com/learnership-programme'], false),
  ('n15_rule_west_wits_documents_and_route_2027', 'n15_west_wits_mining_learnership_2027',
   'provider_west_wits_mining', 'APPLICATION_ROUTE',
   'The official page lists one opening each for Diesel Mechanic, Rigger, Boilermaker and Instrument Mechanician; 36-month structured training; and required documents: certified South African ID, certified Grade 12 certificate or N2 technical results, proof of residence and CV. It instructs applicants to email a CV and cover letter to hr@westwitsmining.com with subject “Learnership Programme – [Your Name]”. Kingsmen has not submitted anything to the employer; a candidate must review and authorise any outbound submission.',
   'OFFICIAL_VERIFIED', array['https://westwitsmining.com/learnership-programme'], false),
  ('n15_rule_ump_postgraduate_review_required_2027', 'n15_ump_postgraduate_admissions_2027',
   'provider_ump', 'PROGRAMME_SPECIFIC_ADMISSION_REVIEW',
   'The official 2027 page confirms a closing date of 30 January 2027 for Honours, postgraduate diplomas, Masters and Doctoral programmes. It does not establish availability, discipline-specific entry requirements or remaining places for each programme. Confirm the chosen qualification’s current official programme page and eligibility before recommending or creating a candidate-ready application.',
   'OFFICIAL_VERIFIED', array['https://www.ump.ac.za/Study-with-us/Application-Process/Online-Applications'], true),
  ('n15_rule_cjc_ellis_park_review_required_2027', 'n15_cjc_ellis_park_applications_2027',
   'provider_cjc_tvet', 'INTAKE_DETAILS_REVIEW_REQUIRED',
   'The official page is titled “2027 Applications are now opened: Ellis Park Campus” but the current page extraction did not expose a complete course list, eligibility criteria or closing date. Keep this entry blocked from candidate-facing recommendations until those details are verified on the official current intake instructions.',
   'OFFICIAL_VERIFIED', array['https://cjc.edu.za/2027-applications-are-now-opened-ellis-park-campus/'], true),
  ('n15_rule_mpumalanga_educator_role_review_required_2026_11', 'n15_mpumalanga_educator_vacancies_2026_11',
   'provider_mpumalanga_education', 'VACANCY_LIST_ROLE_REVIEW_REQUIRED',
   'The official notice covers promotional educator posts and states a deadline of 14 January 2027 at 15:00. It is a notice for a separate detailed vacancy list; serving educators due to operational requirements may be prioritised and the department may withdraw posts. Confirm each post reference, district, teacher-service status requirement, qualifications and application instructions from the detailed official list before candidate recommendations.',
   'OFFICIAL_VERIFIED', array['https://mpeducation.mpg.gov.za/PF/Vacancies/2026/Notice%20NOVEMBER%202026%20OPEN%20VACANCY%20LIST%20NOTICE.pdf'], true)
on conflict (rule_ref) do update set
  programme_ref=excluded.programme_ref, provider_ref=excluded.provider_ref, rule_type=excluded.rule_type,
  rule_text=excluded.rule_text, source_confidence=excluded.source_confidence,
  evidence_refs=excluded.evidence_refs, review_required=excluded.review_required;

insert into public.external_source_observations
  (observation_ref, authority_ref, source_url, source_title, sector, observed_claim, source_confidence,
   observation_status, observed_at, valid_until, stale_after, last_checked_at, evidence_refs, review_reason)
values
  ('n15_observation_west_wits_mining_learnership_2027', 'west_wits_mining_official',
   'https://westwitsmining.com/learnership-programme',
   'West Wits Mining — Social and Labour Plan Learnership Programme 2027',
   'LEARNERSHIP',
   'First-party employer page checked 2026-12-23: full-time 36-month 2027 learnerships in Diesel Mechanic, Rigger, Boilermaker and Instrument Mechanician; closing date 31 January 2027; local-community residency, minimum education, aptitude/safety/medical-fitness conditions and required application documents are explicitly listed.',
   'OFFICIAL_VERIFIED', 'VERIFIED', now(), '2027-01-31 23:59:59+02', now()+interval '24 hours', now(),
   array['https://westwitsmining.com/learnership-programme'], null),
  ('n15_observation_ump_postgraduate_admissions_2027', 'ump_admissions_official',
   'https://www.ump.ac.za/Study-with-us/Application-Process/Online-Applications',
   'University of Mpumalanga — official 2027 online application information',
   'UNIVERSITY',
   'First-party 2027 admissions page checked 2026-12-23: undergraduate and advanced diploma applications close 30 November 2026; Honours, postgraduate diploma, Masters and Doctoral application window closes 30 January 2027. Specific programme requirements and remaining availability must be checked separately.',
   'OFFICIAL_VERIFIED', 'VERIFIED', now(), '2027-01-30 23:59:59+02', now()+interval '24 hours', now(),
   array['https://www.ump.ac.za/Study-with-us/Application-Process/Online-Applications'],
   'The postgraduate application window is source-verified, but individual programme availability and eligibility remain manual-review gates.'),
  ('n15_observation_cjc_ellis_park_applications_2027', 'cjc_tvet_official',
   'https://cjc.edu.za/2027-applications-are-now-opened-ellis-park-campus/',
   'Central Johannesburg TVET College — 2027 Ellis Park Campus application notice',
   'TVET',
   'First-party page checked 2026-12-23: official announcement title states 2027 applications are open for Ellis Park Campus. The fetched page did not expose exact programme availability, candidate eligibility or the closing date.',
   'OFFICIAL_VERIFIED', 'VERIFIED', now(), null, now()+interval '24 hours', now(),
   array['https://cjc.edu.za/2027-applications-are-now-opened-ellis-park-campus/'],
   'Observation confirms the official announcement exists; do not promote the intake until programme, eligibility and deadline are verified.'),
  ('n15_observation_mpumalanga_educator_vacancies_2026_11', 'mpumalanga_education_vacancies_official',
   'https://mpeducation.mpg.gov.za/PF/Vacancies/2026/Notice%20NOVEMBER%202026%20OPEN%20VACANCY%20LIST%20NOTICE.pdf',
   'Mpumalanga Department of Education — November 2026 Open Vacancy List notice',
   'EMPLOYMENT',
   'Official notice checked 2026-12-23 states the vacancy list covers promotional educator posts and applications close Thursday 14 January 2027 at 15:00; the notice refers applicants to the detailed district vacancy list.',
   'OFFICIAL_VERIFIED', 'VERIFIED', now(), '2027-01-14 15:00:00+02', now()+interval '24 hours', now(),
   array['https://mpeducation.mpg.gov.za/PF/Vacancies/2026/Notice%20NOVEMBER%202026%20OPEN%20VACANCY%20LIST%20NOTICE.pdf'],
   'The exact posts and role-level eligibility are not contained in this notice and must be reconciled before candidate-facing recommendation.');

on conflict (observation_ref) do update set
  authority_ref=excluded.authority_ref, source_url=excluded.source_url, source_title=excluded.source_title,
  sector=excluded.sector, observed_claim=excluded.observed_claim, source_confidence=excluded.source_confidence,
  observation_status=excluded.observation_status, observed_at=excluded.observed_at, valid_until=excluded.valid_until,
  stale_after=excluded.stale_after, last_checked_at=excluded.last_checked_at,
  evidence_refs=excluded.evidence_refs, review_reason=excluded.review_reason;

do $$
begin
  if not exists (
    select 1 from public.opportunity_programmes p
    join public.opportunity_providers v on v.provider_ref=p.provider_ref
    join public.opportunity_deadlines d on d.programme_ref=p.programme_ref and d.provider_ref=p.provider_ref
    join public.external_source_observations o on o.source_url=p.exact_link
    join public.opportunity_eligibility_rules r on r.programme_ref=p.programme_ref and r.provider_ref=p.provider_ref
    where p.programme_ref='n15_west_wits_mining_learnership_2027'
      and p.opening_status='OPEN' and p.source_confidence='OFFICIAL_VERIFIED'
      and p.candidate_facing_safe=true and v.safe_to_recommend=true
      and d.deadline_status='CONFIRMED' and d.source_confidence='OFFICIAL_VERIFIED'
      and d.closes_at > now() and cardinality(d.evidence_refs)>0
      and o.observation_ref='n15_observation_west_wits_mining_learnership_2027'
      and o.observation_status='VERIFIED' and o.source_confidence='OFFICIAL_VERIFIED'
      and o.last_checked_at >= now()-interval '24 hours' and o.stale_after > now()
      and r.review_required=false and r.source_confidence='OFFICIAL_VERIFIED'
      and cardinality(r.evidence_refs)>0 and length(btrim(r.rule_text))>0
  ) then
    raise exception 'N15 West Wits source, deadline, freshness or eligibility safety postcondition failed';
  end if;

  if not exists (
    select 1 from public.opportunity_programmes
    where programme_ref='n15_ump_postgraduate_admissions_2027'
      and opening_status='MANUAL_CHECK_REQUIRED' and candidate_facing_safe=false
  ) or not exists (
    select 1 from public.opportunity_programmes
    where programme_ref='n15_cjc_ellis_park_applications_2027'
      and opening_status='MANUAL_CHECK_REQUIRED' and candidate_facing_safe=false
  ) or not exists (
    select 1 from public.opportunity_programmes
    where programme_ref='n15_mpumalanga_educator_vacancies_2026_11'
      and opening_status='MANUAL_CHECK_REQUIRED' and candidate_facing_safe=false
  ) then
    raise exception 'N15 incomplete opportunity details must remain blocked from candidate-facing recommendations';
  end if;
end $$;

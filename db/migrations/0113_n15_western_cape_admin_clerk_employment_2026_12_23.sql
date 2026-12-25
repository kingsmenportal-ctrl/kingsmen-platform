-- N15 official employment listing checked 2026-12-23.
-- Western Cape Agriculture Administration Clerk posts 44/961 are source-complete:
-- Grade 12 requirement, public-service duties, online application route, and close date
-- are explicit in the official DPSA Annexure FF PDF. This creates an opportunity listing,
-- never a candidate-specific match or provider submission.

insert into public.opportunity_source_authorities
  (authority_ref, authority_name, authority_type, base_url, sector_scope, confidence_band, active, notes)
values
  ('wced_agriculture_vacancies_official', 'Western Cape Department of Agriculture — official public-service vacancy circular',
   'PROVINCIAL_GOVERNMENT', 'https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/44/ff.pdf',
   array['EMPLOYMENT'], 'HIGH', true,
   'Official DPSA Annexure FF PDF checked 2026-12-23. Post 44/961 Administration Clerk (Swartland and North West Coast, three posts) lists Grade 12, duties, online application route and closing date 25 January 2027.')
on conflict (authority_ref) do update set
  authority_name=excluded.authority_name, authority_type=excluded.authority_type, base_url=excluded.base_url,
  sector_scope=excluded.sector_scope, confidence_band=excluded.confidence_band, active=excluded.active,
  notes=excluded.notes, updated_at=now();

insert into public.opportunity_providers
  (provider_ref, provider_name, provider_type, sector, province, official_url, accreditation_status,
   source_confidence, safe_to_recommend, evidence_refs)
values
  ('provider_wced_agriculture_admin_clerk', 'Western Cape Government — Department of Agriculture',
   'PROVINCIAL_GOVERNMENT', 'EMPLOYMENT', 'Western Cape',
   'https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/44/ff.pdf', 'NOT_APPLICABLE',
   'OFFICIAL_VERIFIED', true,
   array['https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/44/ff.pdf',
         'https://www.westerncape.gov.za/jobs',
         'https://westerncapegov.erecruit.co'])
on conflict (provider_ref) do update set
  provider_name=excluded.provider_name, provider_type=excluded.provider_type, sector=excluded.sector,
  province=excluded.province, official_url=excluded.official_url, accreditation_status=excluded.accreditation_status,
  source_confidence=excluded.source_confidence, safe_to_recommend=excluded.safe_to_recommend,
  evidence_refs=excluded.evidence_refs, updated_at=now();

insert into public.opportunity_programmes
  (programme_ref, provider_ref, programme_name, sector, delivery_mode, location_text, opening_status,
   source_confidence, candidate_facing_safe, exact_link, evidence_refs)
values
  ('n15_wced_admin_clerk_sw_northwest_coast_2026_2027', 'provider_wced_agriculture_admin_clerk',
   'Western Cape Agriculture Administration Clerk — Swartland and North West Coast (Post 44/961, three posts)',
   'EMPLOYER', 'Online application only', 'Swartland and North West Coast, Western Cape, South Africa',
   'OPEN', 'OFFICIAL_VERIFIED', true,
   'https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/44/ff.pdf',
   array['https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/44/ff.pdf',
         'https://www.westerncape.gov.za/jobs',
         'https://westerncapegov.erecruit.co'])
on conflict (programme_ref) do update set
  provider_ref=excluded.provider_ref, programme_name=excluded.programme_name, sector=excluded.sector,
  delivery_mode=excluded.delivery_mode, location_text=excluded.location_text, opening_status=excluded.opening_status,
  source_confidence=excluded.source_confidence, candidate_facing_safe=excluded.candidate_facing_safe,
  exact_link=excluded.exact_link, evidence_refs=excluded.evidence_refs, updated_at=now();

insert into public.opportunity_deadlines
  (deadline_ref, programme_ref, provider_ref, deadline_type, opens_at, closes_at, deadline_status,
   source_confidence, timezone, evidence_refs)
values
  ('n15_deadline_wced_admin_clerk_2027', 'n15_wced_admin_clerk_sw_northwest_coast_2026_2027',
   'provider_wced_agriculture_admin_clerk', 'APPLICATION_CLOSE_DATE_ONLY', null,
   '2027-01-25 23:59:59+02', 'CONFIRMED', 'OFFICIAL_VERIFIED', 'Africa/Johannesburg',
   array['https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/44/ff.pdf',
         'The official circular gives 25 January 2027 without a clock time; 23:59:59 is a Kingsmen date-only storage convention, not a provider-stated time.'])
on conflict (deadline_ref) do update set
  programme_ref=excluded.programme_ref, provider_ref=excluded.provider_ref, deadline_type=excluded.deadline_type,
  opens_at=excluded.opens_at, closes_at=excluded.closes_at, deadline_status=excluded.deadline_status,
  source_confidence=excluded.source_confidence, timezone=excluded.timezone, evidence_refs=excluded.evidence_refs;

insert into public.opportunity_eligibility_rules
  (rule_ref, programme_ref, provider_ref, rule_type, rule_text, source_confidence, evidence_refs, review_required)
values
  ('n15_rule_wced_admin_clerk_grade12_2027', 'n15_wced_admin_clerk_sw_northwest_coast_2026_2027',
   'provider_wced_agriculture_admin_clerk', 'QUALIFICATION',
   'Official Annexure FF specifies a Senior Certificate (Grade 12) or equivalent qualification. Candidates must review the official notice for the exact post, role reference AGR 70/2026 and any application-specific instructions before applying.',
   'OFFICIAL_VERIFIED',
   array['https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/44/ff.pdf'], false),
  ('n15_rule_wced_admin_clerk_competencies_2027', 'n15_wced_admin_clerk_sw_northwest_coast_2026_2027',
   'provider_wced_agriculture_admin_clerk', 'ROLE_COMPETENCIES',
   'The official advert lists clerical duties, data capture and computer operation, basic public-service legislative/work-process knowledge, MS Office literacy, communication, planning/organisation, and the ability to work independently and in a team.',
   'OFFICIAL_VERIFIED',
   array['https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/44/ff.pdf'], false),
  ('n15_rule_wced_admin_clerk_application_route_2027', 'n15_wced_admin_clerk_sw_northwest_coast_2026_2027',
   'provider_wced_agriculture_admin_clerk', 'APPLICATION_ROUTE',
   'Applications are accepted online only through https://www.westerncape.gov.za/jobs or https://westerncapegov.erecruit.co. The official circular states the closing date is 25 January 2027 and late applications will not be considered. Kingsmen has not applied or sent candidate data to the employer.',
   'OFFICIAL_VERIFIED',
   array['https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/44/ff.pdf',
         'https://www.westerncape.gov.za/jobs',
         'https://westerncapegov.erecruit.co'], false)
on conflict (rule_ref) do update set
  programme_ref=excluded.programme_ref, provider_ref=excluded.provider_ref, rule_type=excluded.rule_type,
  rule_text=excluded.rule_text, source_confidence=excluded.source_confidence,
  evidence_refs=excluded.evidence_refs, review_required=excluded.review_required;

insert into public.external_source_observations
  (observation_ref, authority_ref, source_url, source_title, sector, observed_claim, source_confidence,
   observation_status, observed_at, valid_until, stale_after, last_checked_at, evidence_refs, review_reason)
values
  ('n15_observation_wced_admin_clerk_2027', 'wced_agriculture_vacancies_official',
   'https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/44/ff.pdf',
   'DPSA Public Service Vacancy Circular 44 — Western Cape Agriculture Administration Clerk Post 44/961',
   'EMPLOYMENT',
   'Official Annexure FF PDF checked 2026-12-23: Post 44/961, Administration Clerk — Swartland and North West Coast (three posts), requires Senior Certificate/Grade 12 or equivalent; lists role competencies and duties; online-only application via Western Cape Government jobs/erecruit; closing date 25 January 2027.',
   'OFFICIAL_VERIFIED', 'VERIFIED', now(), '2027-01-25 23:59:59+02', now()+interval '24 hours', now(),
   array['https://www.dpsa.gov.za/dpsa2g/documents/vacancies/2026/44/ff.pdf',
         'https://www.westerncape.gov.za/jobs',
         'https://westerncapegov.erecruit.co'], null)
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
    where p.programme_ref='n15_wced_admin_clerk_sw_northwest_coast_2026_2027'
      and p.opening_status='OPEN' and p.source_confidence='OFFICIAL_VERIFIED'
      and p.candidate_facing_safe=true and v.safe_to_recommend=true
      and d.deadline_status='CONFIRMED' and d.source_confidence='OFFICIAL_VERIFIED'
      and d.closes_at > now() and cardinality(d.evidence_refs)>0
      and o.observation_ref='n15_observation_wced_admin_clerk_2027'
      and o.observation_status='VERIFIED' and o.source_confidence='OFFICIAL_VERIFIED'
      and o.last_checked_at >= now()-interval '24 hours' and o.stale_after > now()
      and r.review_required=false and r.source_confidence='OFFICIAL_VERIFIED'
      and cardinality(r.evidence_refs)>0 and length(btrim(r.rule_text))>0
  ) then
    raise exception 'N15 Western Cape Administration Clerk source, deadline, freshness or eligibility postcondition failed';
  end if;
end $$;

-- N15 source-backed TVET artisan entrepreneurship programme; eligibility review remains mandatory.
-- Checked against Port Elizabeth TVET College's official page on 2026-12-23.
-- The college page gives an application period ending 2027-01-27, but full candidate eligibility
-- was not confirmed. Keep this record excluded from candidate-facing open recommendations.
insert into public.opportunity_source_authorities
  (authority_ref, authority_name, authority_type, base_url, sector_scope, confidence_band, active, notes)
values
  ('port_elizabeth_tvet_official', 'Port Elizabeth TVET College', 'PUBLIC_TVET_COLLEGE',
   'https://www.pecollege.edu.za/allan-gray-makers-2027/', array['TVET','APPRENTICESHIPS'], 'HIGH', true,
   'Official college page for Allan Gray Makers Startup Academy 2027 checked 2026-12-23. Application period shown as 2 November 2026 to 27 January 2027. Programme scope and candidate eligibility require human review before recommendations.')
on conflict (authority_ref) do update set
  authority_name=excluded.authority_name, authority_type=excluded.authority_type, base_url=excluded.base_url,
  sector_scope=excluded.sector_scope, confidence_band=excluded.confidence_band, active=excluded.active,
  notes=excluded.notes, updated_at=now();

insert into public.opportunity_providers
  (provider_ref, provider_name, provider_type, sector, province, official_url, accreditation_status,
   source_confidence, safe_to_recommend, evidence_refs)
values
  ('provider_port_elizabeth_tvet_allan_gray_makers', 'Port Elizabeth TVET College — Allan Gray Makers Startup Academy',
   'PUBLIC_TVET_COLLEGE_PROGRAMME', 'TVET', 'National / participating provinces',
   'https://www.pecollege.edu.za/allan-gray-makers-2027/', 'OFFICIAL_VERIFIED',
   'OFFICIAL_VERIFIED', false,
   array['https://www.pecollege.edu.za/allan-gray-makers-2027/',
         'https://allangraymakers.co.za/startup-academy/'])
on conflict (provider_ref) do update set
  provider_name=excluded.provider_name, provider_type=excluded.provider_type, sector=excluded.sector,
  province=excluded.province, official_url=excluded.official_url, accreditation_status=excluded.accreditation_status,
  source_confidence=excluded.source_confidence, safe_to_recommend=excluded.safe_to_recommend,
  evidence_refs=excluded.evidence_refs, updated_at=now();

insert into public.opportunity_programmes
  (programme_ref, provider_ref, programme_name, sector, delivery_mode, location_text, opening_status,
   source_confidence, candidate_facing_safe, exact_link, evidence_refs)
values
  ('n15_allan_gray_makers_startup_academy_2027', 'provider_port_elizabeth_tvet_allan_gray_makers',
   'Allan Gray Makers Startup Academy 2027 — eligibility review pending', 'TVET',
   'Online application via Allan Gray Makers', 'Participating provinces include Gauteng, Mpumalanga, Limpopo, Eastern Cape, KwaZulu-Natal and North West',
   'MANUAL_CHECK_REQUIRED', 'OFFICIAL_VERIFIED', false,
   'https://www.pecollege.edu.za/allan-gray-makers-2027/',
   array['https://www.pecollege.edu.za/allan-gray-makers-2027/',
         'https://allangraymakers.co.za/startup-academy/'])
on conflict (programme_ref) do update set
  provider_ref=excluded.provider_ref, programme_name=excluded.programme_name, sector=excluded.sector,
  delivery_mode=excluded.delivery_mode, location_text=excluded.location_text, opening_status=excluded.opening_status,
  source_confidence=excluded.source_confidence, candidate_facing_safe=excluded.candidate_facing_safe,
  exact_link=excluded.exact_link, evidence_refs=excluded.evidence_refs, updated_at=now();

insert into public.opportunity_deadlines
  (deadline_ref, programme_ref, provider_ref, deadline_type, opens_at, closes_at, deadline_status,
   source_confidence, timezone, evidence_refs)
values
  ('n15_deadline_allan_gray_makers_2027', 'n15_allan_gray_makers_startup_academy_2027',
   'provider_port_elizabeth_tvet_allan_gray_makers', 'APPLICATION_CLOSE_DATE_ONLY',
   '2026-11-02 00:00:00+02', '2027-01-27 23:59:59+02', 'CONFIRMED', 'OFFICIAL_VERIFIED',
   'Africa/Johannesburg',
   array['https://www.pecollege.edu.za/allan-gray-makers-2027/',
         'https://allangraymakers.co.za/startup-academy/',
         'Official page gives date only; 23:59:59 is Kingsmen date-only storage convention, not a provider-stated time.'])
on conflict (deadline_ref) do update set
  programme_ref=excluded.programme_ref, provider_ref=excluded.provider_ref, deadline_type=excluded.deadline_type,
  opens_at=excluded.opens_at, closes_at=excluded.closes_at, deadline_status=excluded.deadline_status,
  source_confidence=excluded.source_confidence, timezone=excluded.timezone, evidence_refs=excluded.evidence_refs;

insert into public.opportunity_eligibility_rules
  (rule_ref, programme_ref, provider_ref, rule_type, rule_text, source_confidence, evidence_refs, review_required)
values
  ('n15_rule_allan_gray_makers_eligibility_review_2027', 'n15_allan_gray_makers_startup_academy_2027',
   'provider_port_elizabeth_tvet_allan_gray_makers', 'MANUAL_ELIGIBILITY_REVIEW',
   'Human review required before recommending this programme: confirm age, citizenship/residency, education level, required trade background, selection criteria, programme location and any costs directly from the current official programme/application instructions. The college page describes an artisan entrepreneurship/startup academy, not a confirmed formal apprenticeship qualification.',
   'HIGH',
   array['https://www.pecollege.edu.za/allan-gray-makers-2027/',
         'https://allangraymakers.co.za/startup-academy/'], true)
on conflict (rule_ref) do update set
  programme_ref=excluded.programme_ref, provider_ref=excluded.provider_ref, rule_type=excluded.rule_type,
  rule_text=excluded.rule_text, source_confidence=excluded.source_confidence,
  evidence_refs=excluded.evidence_refs, review_required=excluded.review_required;

insert into public.external_source_observations
  (observation_ref, authority_ref, source_url, source_title, sector, observed_claim, source_confidence,
   observation_status, observed_at, valid_until, stale_after, last_checked_at, evidence_refs, review_reason)
values
  ('n15_observation_allan_gray_makers_2027', 'port_elizabeth_tvet_official',
   'https://www.pecollege.edu.za/allan-gray-makers-2027/',
   'Port Elizabeth TVET College — Allan Gray Makers Startup Academy 2027',
   'TVET',
   'Official college page checked 2026-12-23: applications listed for 2 November 2026 through 27 January 2027; participating provinces and trades are listed. Full candidate eligibility and whether this qualifies as a formal training/apprenticeship route are not established by this observation.',
   'OFFICIAL_VERIFIED', 'VERIFIED', now(), '2027-01-27 23:59:59+02', now()+interval '24 hours', now(),
   array['https://www.pecollege.edu.za/allan-gray-makers-2027/',
         'https://allangraymakers.co.za/startup-academy/'],
   'Programme scope and candidate eligibility are not complete; keep programme MANUAL_CHECK_REQUIRED and candidate_facing_safe=false.')
on conflict (observation_ref) do update set
  authority_ref=excluded.authority_ref, source_url=excluded.source_url, source_title=excluded.source_title,
  sector=excluded.sector, observed_claim=excluded.observed_claim, source_confidence=excluded.source_confidence,
  observation_status=excluded.observation_status, observed_at=excluded.observed_at, valid_until=excluded.valid_until,
  stale_after=excluded.stale_after, last_checked_at=excluded.last_checked_at,
  evidence_refs=excluded.evidence_refs, review_reason=excluded.review_reason;

do $$
begin
  if not exists (
    select 1 from public.opportunity_programmes
    where programme_ref='n15_allan_gray_makers_startup_academy_2027'
      and opening_status='MANUAL_CHECK_REQUIRED' and candidate_facing_safe=false
  ) or not exists (
    select 1 from public.opportunity_deadlines
    where deadline_ref='n15_deadline_allan_gray_makers_2027'
      and deadline_status='CONFIRMED' and closes_at > now()
  ) or not exists (
    select 1 from public.opportunity_eligibility_rules
    where rule_ref='n15_rule_allan_gray_makers_eligibility_review_2027' and review_required=true
  ) then
    raise exception 'N15 Allan Gray Makers source safety postcondition failed';
  end if;
end $$;

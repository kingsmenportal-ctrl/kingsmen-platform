"use client";
import {useCallback,useEffect,useState} from "react";
import { getSupabaseAccessToken } from "@/lib/supabase-auth";
type Evidence={evidence_ref:string;evidence_type:string;source_label?:string;captured_at?:string;verification_status:string;verified_at?:string|null;verification_note?:string|null};
type History={event_ref:string;event_type:string;from_status?:string|null;to_status?:string|null;reason_code?:string|null;evidence_ref?:string|null;created_at:string};
type Outcome={outcome_ref:string;outcome_type:string;outcome_status:string;provider_name?:string|null;evidence_ref?:string|null;provider_reference?:string|null;confirmed_at?:string|null;summary?:string|null;next_step?:string|null};
type Application={id:string;application_ref:string;pathway_type:string;status:string;readiness_status:string;provider_reference?:string|null;submitted_at?:string|null;last_status_reason?:string|null;created_at:string;updated_at:string;opportunity?:{title?:string;provider_name?:string;source_url?:string}|null;provider_receipt_verified:boolean;provider_status_evidence_verified:boolean;outcome_verified:boolean;outcomes?:Outcome[];evidence:Evidence[];history:History[]};
type OutcomesResponse={ready?:boolean;error?:string;code?:string;applications?:Application[];policy?:Record<string,boolean>};

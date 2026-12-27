"use client";
import {useCallback,useEffect,useState} from "react";
import { getSupabaseAccessToken } from "@/lib/supabase-auth";

const TASKS=[
 {id:"profile",title:"Reusable profile",description:"Keep your candidate details current and save them to your verified Kingsmen profile."},
 {id:"id",title:"Identity and consent",description:"Complete the authorised identity-review process and current profile-processing consent."},
 {id:"results",title:"Results and documents",description:"Organise results, certificates and application evidence in the private Document Vault."},
 {id:"route",title:"Opportunity and route",description:"Choose a priority route and review current, evidence-backed opportunities."}
] as const;
const PATHWAYS=[
 ["higher-education","Higher Education"],["tvet","TVET"],["seta","SETA programmes & learnerships"],
 ["internships","Internships"],["apprenticeships","Apprenticeships"],["employment","Employment"]
] as const;
type Readiness={ready?:boolean;error?:string;code?:string;completed_tasks?:string[];priority_pathway?:string;revision?:number;updated_at?:string|null;message?:string};

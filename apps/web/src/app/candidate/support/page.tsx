"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import { getSupabaseAccessToken } from "@/lib/supabase-auth";
const CATEGORIES=[
 ["ACCOUNT_ACCESS","Account access and sign-in"],["APPLICATION","Application preparation"],["DOCUMENTS","Documents and uploads"],
 ["FINANCE_PAYMENT","Payment or order"],["REFUND","Refund request"],["DEADLINE_RISK","Urgent deadline risk"],
 ["IDENTITY_REVIEW","Identity review"],["SOURCE_UNCERTAINTY","Opportunity/source concern"],["TECHNICAL_BUG","Technical problem"],["OTHER","Other"]
] as const;
type Ticket={id:string;ticket_ref:string;application_id:string|null;category:string;priority:string;status:string;title:string;description:string;created_at:string;updated_at?:string;closed_at?:string|null};
type Reply={ok?:boolean;code?:string;error?:string;message?:string;tickets?:Ticket[];ticket?:Ticket};

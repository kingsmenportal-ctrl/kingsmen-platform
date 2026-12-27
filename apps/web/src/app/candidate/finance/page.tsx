"use client";
import {useEffect,useState} from "react";
import { getSupabaseAccessToken } from "@/lib/supabase-auth";

const PLANS=[
 {code:"FOUNDATIONAL_ACCORD",name:"Foundational Accord",price:16999,priority:5,capacity:"4 concurrent managed routes",detail:"Core application preparation, document readiness, source checks and standard support."},
 {code:"COLLEGIATE_ORDINANCE",name:"Collegiate Ordinance",price:29999,priority:10,capacity:"8 concurrent managed routes",detail:"Stronger monitoring, education matching and more intensive application preparation."},
 {code:"CHANCELLORS_WRIT",name:"Chancellor's Writ",price:39999,priority:15,capacity:"10 concurrent managed routes",detail:"Priority handling, deeper review and coordinated fallback strategy."},
 {code:"REGENCY_MANDATE",name:"Regency Mandate",price:46999,priority:15,capacity:"12 concurrent managed routes",detail:"Highest service intensity, monitoring and escalation priority."},
 {code:"ARTISAN_CHARTER",name:"Artisan Charter",price:14999,priority:5,capacity:"3 concurrent managed routes",detail:"Work and skills pathway support, CV readiness and streamlined preparation."},
 {code:"GUILDMASTERS_CHARTER",name:"Guildmaster's Charter",price:19999,priority:8,capacity:"5 concurrent managed routes",detail:"Advanced work/skills matching, CV focus and stronger monitoring."},
 {code:"CV_REVAMP",name:"CV Revamp",price:4999,priority:null,capacity:"Standalone CV service",detail:"15 CV versions and 15 matching motivation letters; target 3 business days after complete intake."}
] as const;
type PayFastStatus={module?:string;environment?:string;configuration?:string;missingKeys?:string[];livePaymentsEnabled?:boolean;productionReady?:boolean;realTransactionProven?:boolean};

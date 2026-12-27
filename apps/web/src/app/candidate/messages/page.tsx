"use client";
import {useCallback,useEffect,useState} from "react";
import { getSupabaseAccessToken } from "@/lib/supabase-auth";
type Message={id:string;application_id:string|null;channel:string;direction:string;urgency:string;subject:string|null;body:string;delivery_status:string;evidence_ref:string|null;created_at:string;sent_at:string|null;read_at:string|null};
type Reply={ok?:boolean;error?:string;code?:string;messages?:Message[];policy?:{emailPrimary?:boolean;whatsappUrgentOnly?:boolean;smsBackupOnly?:boolean};message?:Message};

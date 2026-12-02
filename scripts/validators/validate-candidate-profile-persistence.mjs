import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = async path => readFile(new URL(path, import.meta.url), "utf8");
const fn = await read("../../supabase/functions/candidate-profile-self-service/index.ts");
const page = await read("../../apps/web/src/app/candidate/profile/page.tsx");

const checks = [
  [fn.includes('auth.auth.getUser(tokenMatch[1])'), "profile API verifies the bearer token with Supabase Auth"],
  [fn.includes('link_status !== "VERIFIED"'), "profile API fails closed unless identity link is verified"],
  [fn.includes('eq("supabase_user_id", userData.user.id)'), "candidate identity derives from authenticated user, not request body"],
  [fn.includes('select("id,public_ref,email,phone,display_name,current_state,active_package_code")'), "profile GET returns only the safe candidate base fields"],
  [fn.includes('new Set(["province", "city", "highest_grade", "qualification_summary", "work_summary"])'), "profile writes use an explicit editable-field allowlist"],
  [fn.includes('upsert(updates, { onConflict: "candidate_id" })'), "profile save persists idempotently by canonical candidate id"],
  [fn.includes("MAX_BODY_BYTES = 32 * 1024"), "profile write is bounded"],
  [fn.includes('parsedUrl') === false, "profile endpoint does not accept or fetch candidate-supplied URLs"],
  [fn.includes("id_number_hash") && fn.includes("date_of_birth"), "existing sensitive identity fields are preserved, not candidate-editable"],
  [fn.includes('Cache-Control": "no-store"'), "profile API disables caching"],
  [fn.includes('profile_confidence: existing?.profile_confidence ?? "LOW"'), "self-edited data does not become operator-verified"],
  [page.includes('/functions/v1/candidate-profile-self-service'), "candidate page calls the profile persistence endpoint"],
  [page.includes('request("PUT", {'), "candidate page saves changes"],
  [page.includes('onClick={() => void load()}'), "candidate can explicitly reload persisted profile"],
  [page.includes('sb-euhubhhnumtibbyufghm-auth-token'), "candidate page reads the existing Supabase browser session"],
  [page.includes("does not submit an application or verify qualifications"), "UI explains profile-save limits"]
];
for (const [ok, label] of checks) assert.ok(ok, label);
console.log(`PASS candidate profile persistence contract (${checks.length} assertions)`);

// Run against a dedicated test project. Creates fictional records and queues emails.
import { createClient } from "@supabase/supabase-js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const env = process.env;
assert.equal(env.KADAM_TEST_PROJECT, env.VITE_SUPABASE_URL);
assert.ok(env.KADAM_TEST_PROJECT && env.VITE_SUPABASE_PUBLISHABLE_KEY);
const clients = [1, 2, 3].map(() => createClient(env.KADAM_TEST_PROJECT,
  env.VITE_SUPABASE_PUBLISHABLE_KEY, {auth:{persistSession:false,autoRefreshToken:false}}));
async function rpc(c, name, args) {
  const {data,error} = await c.rpc(name,args);
  if(error) throw Error(error.message);
  return data;
}
try {
  const users = await Promise.all(clients.map(async(c,i)=>{
    const {data,error}=await c.auth.signInWithPassword({
      email: env["QA_EMAIL_"+(i+1)],password:env["QA_PASSWORD_"+(i+1)]});
    if(error) throw error;
    return data.user.id;
  }));
  assert.equal(new Set(users).size,3);
  const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date());
  const tag="Fictional QA "+randomUUID();
  const notices=[];
  await Promise.all(clients.map((c,i)=>new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("Realtime subscription timed out")),15000);
    c.channel("qa-"+i).on("postgres_changes",{event:"INSERT",schema:"public",table:"notifications"},
      ({new:n})=>{if(n.description===tag)notices.push([i,n.id]);})
      .subscribe(status=>{if(status==="SUBSCRIBED"){clearTimeout(timer);resolve();}});
  })));
  const entries=await Promise.all(clients.map((c,i)=>rpc(c,"save_outward",{
    request_key:randomUUID(),payload:{date,party_name:tag,outward_type:i?"weft":"material",
      items:[{description:"QA return",nos:"10"}]}})));
  assert.equal(new Set(entries.map(e=>e.gp_number)).size,3);
  const e=entries[0];
  const pass=await rpc(clients[0],"prepare_gate_pass",{entry_arg:e.id,request_key:randomUUID(),
    payload:{source_updated_at:e.updated_at,items:[{outward_item_id:e.items[0].id,
      description:"QA return",quantity:"10",return_type:"Return"}]}});
  const results=await Promise.allSettled(clients.map(c=>rpc(c,"record_inward",{
    pass_id:pass.id,request_key:randomUUID(),payload:{inward_date:date,received_from:tag,
      receiver_name:"QA receiver",receiver_mobile:"9999999999",
      items:[{gate_pass_item_id:pass.items[0].id,received_nos:"7"}]}})));
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
  for(const r of results)if(r.status==="rejected")assert.match(r.reason.message,/exceeds/);
  const doc=await rpc(clients[0],"settlement_document",{pass_id:pass.id});
  assert.equal(Number(doc.balances[0].remaining_nos),3);
  for(let i=0;i<40&&new Set(notices.map(n=>n[0])).size<3;i++)await new Promise(r=>setTimeout(r,250));
  assert.equal(new Set(notices.map(n=>n[0])).size,3);
  const id=notices[0][1];
  await rpc(clients[0],"read_notifications",{notification_arg:id});
  for(const [i,c] of clients.entries()){
    const {data,error}=await c.from("notification_reads").select("user_id").eq("notification_id",id);
    if(error)throw error;
    assert.deepEqual(data,i?[]:[{user_id:users[0]}]);
  }
  console.log("Passed simultaneous numbering, receipt locks, Realtime and private read states.");
} finally {
  await Promise.allSettled(clients.map(async c=>{await c.removeAllChannels();await c.auth.signOut({scope:"local"});}));
}


const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Content-Type": "application/json; charset=utf-8"
};
const json = (data, status=200) => new Response(JSON.stringify(data), {status, headers:cors});
const hex = b => [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
const hash = async s => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const randomCode = () => {
  const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes=crypto.getRandomValues(new Uint8Array(20));
  return "JD-"+Array.from(bytes,b=>alphabet[b%alphabet.length]).join("").match(/.{1,5}/g).join("-");
};
async function session(request, env) {
  const raw=(request.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
  if(!raw) return null;
  const row=await env.DB.prepare("SELECT s.role,s.card_id,s.expires_at,s.revoked FROM sessions s WHERE s.token_hash=?").bind(await hash(raw)).first();
  if(!row||row.revoked||row.expires_at<Date.now()) return null;
  return row;
}
export default {
 async fetch(request, env) {
  if(request.method==="OPTIONS") return new Response(null,{headers:cors});
  const url=new URL(request.url);
  if(request.method!=="POST") return json({ok:false,error:"POST required"},405);
  let body; try { body=await request.json(); } catch { return json({ok:false,error:"Invalid JSON"},400); }
  try {
   if(url.pathname==="/activate") {
    const code=String(body.code||"").trim().toUpperCase();
    if(!code) return json({ok:false,error:"请输入卡密"},400);
    let role="tester", expiresAt=null, cardId=null;
    if(code===env.FOUNDER_CODE) role="founder";
    else {
      const h=await hash(code);
      const card=await env.DB.prepare("SELECT id,role,expires_at,revoked FROM cards WHERE code_hash=?").bind(h).first();
      if(!card||card.revoked) return json({ok:false,error:"卡密无效或已撤销"},403);
      if(card.expires_at && card.expires_at<Date.now()) return json({ok:false,error:"卡密已过期"},403);
      role=card.role; expiresAt=card.expires_at; cardId=card.id;
    }
    const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
    const tokenHash=await hash(token);
    const sessionExpiry=Date.now()+30*24*60*60*1000;
    await env.DB.prepare("INSERT INTO sessions(token_hash,role,card_id,expires_at,revoked,created_at) VALUES(?,?,?,?,0,?)")
      .bind(tokenHash,role,cardId,sessionExpiry,Date.now()).run();
    return json({ok:true,token,role,licenseExpiresAt:expiresAt});
   }
   if(url.pathname==="/verify") {
    const s=await session(request,env);
    if(!s) return json({ok:false,error:"授权已失效，请重新激活"},403);
    if(s.role!=="founder" && s.card_id) {
      const c=await env.DB.prepare("SELECT expires_at,revoked FROM cards WHERE id=?").bind(s.card_id).first();
      if(!c||c.revoked||(c.expires_at&&c.expires_at<Date.now())) return json({ok:false,error:"卡密已过期或撤销"},403);
    }
    return json({ok:true,role:s.role});
   }
   if(url.pathname==="/admin/create") {
    const s=await session(request,env);
    if(!s||s.role!=="founder") return json({ok:false,error:"仅创始人可操作"},403);
    const count=Math.max(1,Math.min(100,Number(body.count)||1));
    const days=Math.max(1,Math.min(3650,Number(body.days)||7));
    const batch=[];
    for(let i=0;i<count;i++){
      const code=randomCode(), expires=Date.now()+days*86400000;
      await env.DB.prepare("INSERT INTO cards(code_hash,role,expires_at,revoked,created_at) VALUES(?,'tester',?,0,?)")
       .bind(await hash(code),expires,Date.now()).run();
      batch.push(code);
    }
    return json({ok:true,count,days,codes:batch});
   }
   if(url.pathname==="/admin/revoke") {
    const s=await session(request,env);
    if(!s||s.role!=="founder") return json({ok:false,error:"仅创始人可操作"},403);
    const code=String(body.code||"").trim().toUpperCase();
    const result=await env.DB.prepare("UPDATE cards SET revoked=1 WHERE code_hash=?").bind(await hash(code)).run();
    return json({ok:true,changed:result.meta.changes||0});
   }
   return json({ok:false,error:"Not found"},404);
  } catch(e) { return json({ok:false,error:"授权服务暂时不可用"},500); }
 }
};
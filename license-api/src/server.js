import express from "express";
import pg from "pg";
import crypto from "node:crypto";

const { Pool } = pg;
const app = express();
app.use(express.json({limit:"16kb"}));
app.use((req,res,next)=>{res.setHeader("Access-Control-Allow-Origin","*");res.setHeader("Access-Control-Allow-Headers","Content-Type,Authorization");res.setHeader("Access-Control-Allow-Methods","POST,GET,OPTIONS");if(req.method==="OPTIONS")return res.sendStatus(204);next();});
const pool = new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_URL?.includes("localhost")?false:{rejectUnauthorized:false}});
const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const newCode = () => "JD-"+crypto.randomBytes(16).toString("hex").toUpperCase().match(/.{1,4}/g).join("-");
async function init(){
 await pool.query(`CREATE TABLE IF NOT EXISTS cards(id BIGSERIAL PRIMARY KEY,code_hash TEXT UNIQUE NOT NULL,role TEXT NOT NULL DEFAULT 'tester',expires_at BIGINT,revoked BOOLEAN NOT NULL DEFAULT FALSE,created_at BIGINT NOT NULL)`);
 await pool.query(`CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,role TEXT NOT NULL,card_id BIGINT REFERENCES cards(id),expires_at BIGINT NOT NULL,revoked BOOLEAN NOT NULL DEFAULT FALSE,created_at BIGINT NOT NULL)`);
}
async function auth(req){
 const token=(req.headers.authorization||"").replace(/^Bearer\\s+/i,"");
 if(!token)return null;
 const {rows}=await pool.query("SELECT role,card_id,expires_at,revoked FROM sessions WHERE token_hash=$1",[sha(token)]);
 const s=rows[0]; if(!s||s.revoked||Number(s.expires_at)<Date.now())return null;
 if(s.card_id){const c=(await pool.query("SELECT expires_at,revoked FROM cards WHERE id=$1",[s.card_id])).rows[0];if(!c||c.revoked||(c.expires_at&&Number(c.expires_at)<Date.now()))return null;}
 return s;
}
app.get("/health",(_,res)=>res.json({ok:true,service:"jiaoda-license"}));
app.post("/activate",async(req,res)=>{
 try{
  const code=String(req.body?.code||"").trim().toUpperCase();if(!code)return res.status(400).json({ok:false,error:"请输入卡密"});
  let role="tester",cardId=null,licenseExpiresAt=null;
  if(code===process.env.FOUNDER_CODE){role="founder";}
  else{
   const {rows}=await pool.query("SELECT id,role,expires_at,revoked FROM cards WHERE code_hash=$1",[sha(code)]);
   const c=rows[0];if(!c||c.revoked)return res.status(403).json({ok:false,error:"卡密无效或已撤销"});
   if(c.expires_at&&Number(c.expires_at)<Date.now())return res.status(403).json({ok:false,error:"卡密已过期"});
   role=c.role;cardId=c.id;licenseExpiresAt=c.expires_at;
  }
  const token=crypto.randomBytes(32).toString("hex"),expires=Date.now()+30*86400000;
  await pool.query("INSERT INTO sessions(token_hash,role,card_id,expires_at,created_at) VALUES($1,$2,$3,$4,$5)",[sha(token),role,cardId,expires,Date.now()]);
  res.json({ok:true,token,role,licenseExpiresAt});
 }catch(e){res.status(503).json({ok:false,error:"授权服务暂时不可用"});}
});
app.post("/verify",async(req,res)=>{try{const s=await auth(req);if(!s)return res.status(403).json({ok:false,error:"授权已失效，请重新激活"});res.json({ok:true,role:s.role});}catch(e){res.status(503).json({ok:false,error:"授权服务暂时不可用"});}});
app.post("/admin/create",async(req,res)=>{try{const s=await auth(req);if(!s||s.role!=="founder")return res.status(403).json({ok:false,error:"仅创始人可操作"});const count=Math.max(1,Math.min(100,Number(req.body?.count)||1)),days=Math.max(1,Math.min(3650,Number(req.body?.days)||7)),codes=[];for(let i=0;i<count;i++){const code=newCode();await pool.query("INSERT INTO cards(code_hash,role,expires_at,created_at) VALUES($1,'tester',$2,$3)",[sha(code),Date.now()+days*86400000,Date.now()]);codes.push(code);}res.json({ok:true,count,days,codes});}catch(e){res.status(503).json({ok:false,error:"生成卡密失败"});}});
app.post("/admin/revoke",async(req,res)=>{try{const s=await auth(req);if(!s||s.role!=="founder")return res.status(403).json({ok:false,error:"仅创始人可操作"});const code=String(req.body?.code||"").trim().toUpperCase();const result=await pool.query("UPDATE cards SET revoked=TRUE WHERE code_hash=$1",[sha(code)]);res.json({ok:true,changed:result.rowCount});}catch(e){res.status(503).json({ok:false,error:"撤销失败"});}});
const port=process.env.PORT||10000;
init().then(()=>app.listen(port,"0.0.0.0",()=>console.log("license api listening on "+port))).catch(e=>{console.error(e);process.exit(1);});

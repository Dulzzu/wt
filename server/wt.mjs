import { getStore } from "./blobs.mjs";
import { json, authUser, isAdmin, saveUser, audit, allUsers, mineX } from "./lib.mjs";
const S=()=>getStore("wt-settings"), D=864e5, OFF=0;
export const extra=async()=>({social:{},discount:{percent:0,until:0},usdPer1000:.005,minePerDay:1000,withdrawOn:false,tasks:[],logo:"",...(await S().get("extra",{type:"json"}))});
const clean=(v)=>{try{const q=new URL(String(v).trim());return q.protocol==="https:"&&q.href.length<300?q.href.replace(/\/$/,""):""}catch{return""}};
const day=(t)=>Math.floor((t+OFF)/D), end=(d)=>(d+1)*D-OFF;
export default async (req)=>{
 const x=await extra(); x.usdPer1000||=.005; const b=req.method==="POST"?await req.json().catch(()=>({})):{};
 if(b.action==="admin"){ if(!isAdmin(req))return json({error:"unauthorized"},401);
  if(b.data==="list")return json((await allUsers()).flatMap(u=>Object.entries(u.subs||{}).filter(([,v])=>v.status==="pending").map(([id,v])=>({email:u.email,id,...v}))));
  if(b.review){const r=b.review,u=await getStore("wt-users").get("user:"+r.email,{type:"json"}),v=u?.subs?.[r.id];
   if(v?.status!=="pending")return json({error:"not_pending"},400);
   v.status=r.ok?"approved":"rejected";if(r.ok)u.wtPoints=(u.wtPoints||0)+500;await saveUser(u);await audit("task_review",r);return json({ok:true});}
  const n={...x,...b.data}; if(n.logo&&!/^data:image\/(png|webp|svg\+xml|jpeg);base64,/.test(n.logo))return json({error:"bad_logo"},400);
  if(n.logo.length>7e5)return json({error:"logo_too_big"},400);
  await S().setJSON("extra",n); await audit("extra_updated"); return json({ok:true}); }
 const u=await authUser(req);
 if(req.method!=="POST")return json(x); if(!u)return json({error:"unauthorized"},401);
 const t=Date.now(), m=u.mine;
 if(m&&!m.paid&&m.day<day(t)){u.wtPoints=(u.wtPoints||0)+Math.floor((m.base||1000)*(m.x||1)*(end(m.day)-m.start)/D);m.paid=true;}
 if(b.action==="mine"&&(!u.mine||u.mine.day<day(t)))u.mine={day:day(t),start:t,x:mineX(u),base:+x.minePerDay||1000};
 if(b.action==="task"){const k=x.tasks.find(a=>a.id===b.id); u.subs=u.subs||{};
  if(!k||["pending","approved"].includes(u.subs[k.id]?.status))return json({error:"already_sent"},400);
  const links={profile:clean(b.profile),...(k.post?{post:clean(b.post)}:{})};
  if(Object.values(links).some(v=>!v))return json({error:"bad_link"},400);
  const P=getStore("wt-proofs");
  for(const[t2,v]of Object.entries(links)){const key=t2==="post"?"post:"+v:"profile:"+v,o=await P.get(key);if(o&&o!==u.email)return json({error:"link_used_by_another_account"},409);await P.set(key,u.email);}
  u.subs[k.id]={...links,title:k.title,status:"pending"};}
 if(b.action==="wallet"){if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(b.address||""))return json({error:"bad_wallet"},400);u.solana=b.address;}
 if(b.action==="convert")return json({error:"convert_off"},400);
 await saveUser(u);
 return json({...x,logo:undefined,points:u.wtPoints||0,solana:u.solana||"",subs:u.subs||{},mine:u.mine&&u.mine.day===day(t)?{start:u.mine.start,end:end(u.mine.day),rate:(u.mine.base||1000)*(u.mine.x||1)}:null,
  usd:Math.max(0,(u.referralEarnings||0)-(u.withdrawals||[]).filter(w=>w.status!=="rejected").reduce((a,w)=>a+w.amount,0))});
};
export const config={path:"/api/wt"};

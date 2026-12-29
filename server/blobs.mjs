import { env } from "cloudflare:workers";
export const getStore = (n) => { const k=(x)=>n+"/"+x, q=(s,...a)=>env.DB.prepare(s).bind(...a);
 const set=(x,v)=>q("INSERT OR REPLACE INTO kv VALUES(?,?)",k(x),v).run();
 return { async get(x,o={}){const r=await q("SELECT v FROM kv WHERE k=?",k(x)).first();return r?(o.type==="json"?JSON.parse(r.v):r.v):null},
 set, setJSON:(x,v)=>set(x,JSON.stringify(v)), delete:(x)=>q("DELETE FROM kv WHERE k=?",k(x)).run(),
 async list({prefix=""}={}){const r=await q("SELECT k FROM kv WHERE k>=? AND k<?",k(prefix),k(prefix)+"\uffff").all();return{blobs:r.results.map(b=>({key:b.k.slice(n.length+1)}))}}};};

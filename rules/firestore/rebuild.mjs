// Deterministic, offline rebuild for the supplied source revision only.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {strict as assert} from 'node:assert';
const file = name=>new URL(name,import.meta.url);
const candidate = new URL('../../firestore.rules',import.meta.url);
const hash = text=>createHash('sha256').update(text).digest('hex');
const src=readFileSync(file('firestore.source.rules'),'utf8').replaceAll('\r\n','\n');
assert.equal(hash(src),'53833189685f958942297ebbd8897c3661c73a0b4cda3283306fe2e204a3677e','Source changed. Review extraction boundaries and retest before adapting.');
const {extract,names}=JSON.parse(readFileSync(file('symbols.json'),'utf8'));
// Keep the original expressions on both sensitive update paths, including their callees.
const ranges=JSON.parse(readFileSync(file('inline.json'),'utf8'));
const points=Array.from(src);
let s='', cursor=0;
for(const [a,b] of ranges){assert(a>=cursor);s+=points.slice(cursor,a).join('')+'@@'+a+'@@';cursor=b;}
s+=points.slice(cursor).join('');
const start=src.indexOf('    function isSignedIn');
const definitions=[];
for(const [name,expr] of Object.entries(extract)){
  const escaped=expr.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  s=s.replace(new RegExp('(?<![\\w.])'+escaped+'(?!\\w)','g'),name+'()');
  definitions.push('    function '+name+'() { return '+expr+'; }\n');
}
for (const [a,b] of ranges) s=s.replace('@@'+a+'@@',()=>points.slice(a,b).join(''));
s=s.slice(0,start)+definitions.join('')+'\n'+s.slice(start);
const inverse=Object.fromEntries(Object.entries(names).map(([key,val])=>[val,key]));
const rename=(text,map)=>text.replace(/(?<![.\w])\b(\w+)(?=\()/g,x=>map[x]??x);
let t=rename(s,names);
let expanded=rename(t,inverse);
assert.equal(expanded,s);
expanded=expanded.slice(0,start)+expanded.slice(expanded.indexOf('    function isSignedIn'));
for(const [name,expr] of Object.entries(extract).reverse()) expanded=expanded.replaceAll(name+'()',()=>expr);
assert.equal(expanded,src,'Source round trip failed');
t=t.replace(/^( +)function (\w+)\(/gm,(line,space,key)=>{
 const name=inverse[key]??key;
 return name in extract || name===key ? line : space+'// '+name+'\n'+line;
});
t=t.slice(0,start)+`    // SAMPRITI compact rules. Short names are local function identifiers only.
    // Helpers below are lazy reads of the original expressions. Original helper
    // names are listed above their definitions. Keep the authored source in Git.
`+t.slice(start);
assert.equal(hash(t),'a2f84752522ebfe8a437a1259d0fb34359b6f85456215dcb4f07427738c55cb8');
if (process.argv.includes('--write')) writeFileSync(candidate,t);
assert.equal(readFileSync(candidate,'utf8'),t);
console.log('Verified supplied revision, source round trip and candidate SHA-256.');

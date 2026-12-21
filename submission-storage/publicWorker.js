// Cloudflare Worker ES module. Custodian setup only. No upload API.
const scope='https://www.googleapis.com/auth/drive.file';
const enc=new TextEncoder(), bytes=s=>enc.encode(s);
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const rand=()=>b64(crypto.getRandomValues(new Uint8Array(32))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const digest=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(s)));
function page(msg,status=200,cookie){
 const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; form-action 'self' https://accounts.google.com; frame-ancestors 'none'; base-uri 'none'",'X-Content-Type-Options':'nosniff'};
 if(cookie)headers['Set-Cookie']=cookie;
 return new Response('<!doctype html><meta name="viewport" content="width=device-width"><title>SAMPRITI Drive</title><h2>SAMPRITI Drive</h2>'+msg,{status,headers});
}
class HttpFailure extends Error { constructor(status){super();this.status=status;} }
async function api(url,init){
 const r=await fetch(url,{...init,redirect:'manual'});
 if(!r.ok)throw new HttpFailure(r.status);
 return r.json();
}
export default {async fetch(req,e,profile){
 const {workerOrigin:host,callback}=profile,staging=profile.name==='staging';
 let step='01 configuration';
 try{
 const u=new URL(req.url),db=e.STORAGE_DB;
 if(u.origin!==host)return page('Unknown host',404);
 // Retain these public routes across future deployments.
 const verification='google9c1370eac62a0719.html';
 if(['GET','HEAD'].includes(req.method)){
 const send=body=>new Response(req.method==='HEAD'?null:body,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
 if(!staging&&u.pathname==='/'+verification)return send('google-site-verification: '+verification);
 const pages=new Map([
 ['/', ['SAMPRITI CMS Storage',`<p>This service connects the Journal Society’s Google Drive to SAMPRITI CMS for editorial work at Shri Jagannath Medical College &amp; Hospital, Puri.</p>
 <h2>Who connects the account?</h2><p>The designated society officer authorizes the dedicated storage account. Members do not need to connect their personal Google Drive accounts.</p>
 <h2>What the service does</h2><p>It checks the account and locates the private SAMPRITI CMS folder. The connection is being prepared for project submissions. Member uploads are not available through this page.</p>
 <p>Read our <a href="/privacy">Privacy Policy</a> for details about Google account access and how to disconnect.</p>`]],
 ['/privacy',['Privacy Policy',`<p>This notice covers the SAMPRITI CMS Storage connection operated by the SAMPRITI Journal Society at Shri Jagannath Medical College &amp; Hospital, Puri.</p>
 <h2>Google account access</h2><p>We use the Google account email to verify the designated owner. The drive.file permission lets the service view, create, edit and delete specific files used with this app. During connection we check folder identity, ownership and sharing status. We do not request access to the entire Drive.</p>
 <h2>Storage and use</h2><p>Google hosts the private folder. Cloudflare Workers processes the connection. Cloudflare D1 stores the encrypted refresh token and folder identifier, plus a connection timestamp. The configured owner email is held as a Worker secret. A temporary browser cookie and database record validate each connection attempt. They expire for authentication after ten minutes. Unused expired records are cleared on a subsequent setup attempt.</p>
 <h2>Sharing and removal</h2><p>We use this information only to operate the society’s storage connection. We do not sell Google user data or use it for advertising. The officer can revoke access in <a href="https://myaccount.google.com/connections">Google Account connections</a>. Revocation does not delete Drive files or the database record. We retain the connection until replaced or removed. Contact us to request removal of stored information.</p>`]],
 ['/terms',['Terms of Service',`<p>SAMPRITI CMS Storage is for authorized Journal Society work at Shri Jagannath Medical College &amp; Hospital, Puri.</p>
 <h2>Authorized use</h2><p>Only the designated officer may connect the society’s storage account. Keep credentials private and report suspected unauthorized access promptly. Use only material you have permission to handle. Do not store identifiable patient records or clinical images in this service.</p>
 <h2>Availability and handover</h2><p>Access depends on the society’s authorization, available storage and provider availability. Keep independent copies of important work. Outgoing officers should coordinate account handover with the society before relinquishing access.</p>`]]
 ]);
 const entry=pages.get(u.pathname);
 if(entry){
 const [title,body]=entry;
 return send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | SAMPRITI</title>
 <style>body{margin:auto;max-width:660px;padding:5vh 6vw;background:#fbf8ef;color:#152e45;font:17px/1.65 system-ui}nav,footer{border-block:1px solid #c8b997;padding:16px 0;font-size:15px}nav{display:flex;flex-wrap:wrap;gap:1rem}a{color:#15565a;overflow-wrap:anywhere}h1,h2{font-family:Georgia,serif;line-height:1.15}h1{font-size:clamp(32px,6vw,50px)}h2{font-size:24px;margin-top:32px}footer{margin-top:38px}</style>
 <nav><a href="/">SAMPRITI CMS Storage</a><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Service</a></nav><main><h1>${title}</h1>${body}</main><footer>Journal Society · SJMCH Puri<br><a href="mailto:contact@example.org">contact@example.org</a></footer></html>`);
 }
 }
 if(req.method==='GET'&&u.pathname==='/setup')return page('<form method="post" action="/start"><label>Reconnect code <input required type="password" autocomplete="off" name="code"></label> <button>'+(staging?'Connect staging Drive':'Reconnect Google Drive')+'</button></form>');
 const start=req.method==='POST'&&u.pathname==='/start';
 if(!start&&!(req.method==='GET'&&u.pathname==='/oauth/callback'))return page('Unavailable',404);
 if(!db?.prepare||!e.GOOGLE_CLIENT_ID||!e.GOOGLE_CLIENT_SECRET||!e.DRIVE_OWNER_EMAIL||!e.RECONNECT_CODE||e.RECONNECT_CODE.length<32||!e.DRIVE_KEY||e.DRIVE_KEY===e.RECONNECT_CODE)return page('Setup disabled or configuration missing.',503);
 step='02 key decoding';
 const raw=Uint8Array.from(atob(e.DRIVE_KEY),c=>c.charCodeAt(0));
 if(raw.length!==32)return page('Invalid key length.',503);
 const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
 step='03 owner configuration';
 const owner=e.DRIVE_OWNER_EMAIL.trim().toLowerCase();
 const sql=(q,...p)=>db.prepare(q).bind(...p);
 if(start){
 if(req.headers.get('Origin')!==host||!req.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')||Number(req.headers.get('Content-Length')||9999)>1024)return page('Rejected',403);
 const code=new URLSearchParams(await req.text()).get('code')||'';
 const a=await digest(code),b=await digest(e.RECONNECT_CODE);
 let diff=0;for(let i=0;i<32;i++)diff|=a[i]^b[i];
 if(diff)return page('Invalid setup code.',403);
 step='04 database initialization';
 await db.prepare('CREATE TABLE IF NOT EXISTS drive_reauth (state TEXT PRIMARY KEY, browser TEXT NOT NULL, expires INTEGER NOT NULL)').run();
 await db.prepare('CREATE TABLE IF NOT EXISTS drive_connection (id INTEGER PRIMARY KEY CHECK(id=1), iv TEXT NOT NULL, ciphertext TEXT NOT NULL, connected INTEGER NOT NULL)').run();
 if(!staging&&!await db.prepare('SELECT id FROM drive_connection WHERE id=1').first())return page('No existing connection.',409);
 await sql('DELETE FROM drive_reauth WHERE expires<=?',Date.now()).run();
 const state=rand(),browser=rand();
 await sql('INSERT INTO drive_reauth VALUES(?,?,?)',state,b64(await digest(browser)),Date.now()+600000).run();
 const params=new URLSearchParams({client_id:e.GOOGLE_CLIENT_ID,redirect_uri:callback,response_type:'code',scope,access_type:'offline',prompt:'consent select_account',state});
 return new Response(null,{status:303,headers:{Location:'https://accounts.google.com/o/oauth2/v2/auth?'+params,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','Set-Cookie':'__Host-drive='+browser+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600'}});
 }
 const browser=req.headers.get('Cookie')?.match(/(?:^|; *)__Host-drive=([\w-]{43})(?:;|$)/)?.[1];
 const state=u.searchParams.get('state'),code=u.searchParams.get('code');
 if(!browser||!state||!code||u.searchParams.has('error'))return page('Cancelled or invalid request.',400);
 step='05 session validation';
 const used=await sql('DELETE FROM drive_reauth WHERE state=? AND browser=? AND expires>?',state,b64(await digest(browser)),Date.now()).run();
 if(used.meta.changes!==1)return page('Invalid or expired session.',403);
 const token=async params=>api('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({...params,client_id:e.GOOGLE_CLIENT_ID,client_secret:e.GOOGLE_CLIENT_SECRET})});
 step='06 Google code exchange';
 const t=await token({grant_type:'authorization_code',code,redirect_uri:callback});
 if(!t.refresh_token||t.scope!==scope)return page('Expected only drive.file and offline access. Check consent.',403);
 step='07 Google token refresh';
 const refreshed=await token({grant_type:'refresh_token',refresh_token:t.refresh_token});
 if(!refreshed.access_token)throw Error();
 const drive=(path,opts={})=>api('https://www.googleapis.com/drive/v3/'+path,{...opts,headers:{Authorization:'Bearer '+refreshed.access_token,'Content-Type':'application/json'}});
 step='08 Drive account check';
 const about=await drive('about?fields=user(emailAddress)');
 if(about.user?.emailAddress?.toLowerCase()!==owner)return page('Wrong Google account. Nothing stored.',403);
 step='09 existing connection';
 const old=await db.prepare('SELECT iv,ciphertext FROM drive_connection WHERE id=1').first();
 const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 let saved;
 if(old){
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(old.iv),additionalData:bytes(host+'|'+owner)},key,decode(old.ciphertext));
 saved=JSON.parse(new TextDecoder().decode(plain));
 }
 if((!staging&&!saved?.rootId)||saved?.refreshToken===t.refresh_token||(!staging&&t.refresh_token_expires_in!=null))return page(staging?'No fresh credential received. Check publishing status.':'No fresh unrestricted-duration credential received. Check publishing status.',409);
 const tag=staging?'sampriti_staging_root_v1':'sampriti_root_v1';
 const query=new URLSearchParams({q:"trashed=false and 'root' in parents and mimeType='application/vnd.google-apps.folder' and appProperties has { key='purpose' and value='"+tag+"' }",fields:'nextPageToken,files(id,shared,ownedByMe)'});
 step='09 folder search';
 const list=await drive('files?'+query);
 step='10 multiple folder check';
 if(list.nextPageToken||list.files.length>1)throw Error();
 let folder=list.files[0];
 if(staging){
 const identity=()=>db.prepare('SELECT root_id FROM staging_identity WHERE id=1').first();
 let reserved=(await identity())?.root_id;
 if(!reserved&&!old&&!folder){
 const {ids}=await drive('files/generateIds?count=1&space=drive');
 if(!ids?.[0]||!/^[\w-]+$/.test(ids[0]))throw Error();
 await sql('UPDATE staging_identity SET root_id=? WHERE id=1 AND root_id IS NULL',ids[0]).run();
 reserved=(await identity())?.root_id;
 }
 if(!reserved||(folder&&folder.id!==reserved))throw Error();
 if(!old&&!folder){
 try{
 folder=await drive('files?fields=id,shared,ownedByMe',{method:'POST',body:JSON.stringify({
 id:reserved,name:'SAMPRITI CMS Staging',mimeType:'application/vnd.google-apps.folder',appProperties:{purpose:tag},
 })});
 }catch(err){
 if(!(err instanceof HttpFailure)||err.status!==409)throw err;
 const retry=await drive('files?'+query);
 if(retry.nextPageToken||retry.files.length!==1)throw Error();
 folder=retry.files[0];
 }
 if(folder?.id!==reserved)throw Error();
 }
 }
 if(!folder||(old&&folder.id!==saved?.rootId))return page('Original folder not found. Connection unchanged.',409);
 step='12 folder privacy check';
 if(!folder.id||folder.shared!==false||folder.ownedByMe!==true)throw Error();
 step='13 encryption';
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:bytes(host+'|'+owner)},key,bytes(JSON.stringify({refreshToken:t.refresh_token,rootId:folder.id})));
 step='14 database save';
 const result=old?await sql('UPDATE drive_connection SET iv=?, ciphertext=?, connected=? WHERE id=1 AND iv=? AND ciphertext=?',b64(iv),b64(sealed),Date.now(),old.iv,old.ciphertext).run():
 await sql('INSERT OR IGNORE INTO drive_connection VALUES(1,?,?,?)',b64(iv),b64(sealed),Date.now()).run();
 if(result.meta.changes!==1)return page('Concurrent change. Check connection.',409);
 return page(staging?'Staging Drive connected. Remove STAGING_RECONNECT_CODE from the Worker.':'Reconnected to the same private folder. Remove RECONNECT_CODE from the Worker.',200,'__Host-drive=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0');
 }catch(err){return page('Setup stopped at '+step+(err instanceof HttpFailure?' (HTTP '+Number(err.status)+')':''),502)}
}};

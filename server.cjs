'use strict';
const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path'),{timingSafeEqual,createHash}=require('node:crypto');
const backend=require('./backend.cjs');
const digest=s=>createHash('sha256').update(s).digest();
function redact(value){
  if(Array.isArray(value))return value.map(redact);
  if(!value||typeof value!=='object')return value;
  const result={};
  for(const [k,v] of Object.entries(value)){
    if(['managedFields','annotations','data','binaryData','stringData'].includes(k))continue;
    if(k==='value'&&typeof value.name==='string'){result[k]='[redacted]';continue}
    result[k]=redact(v);
  }
  return result;
}
function preserve(live,edited){
  if(Array.isArray(live))return Array.isArray(edited)?edited.map(entry=>preserve(live.find(v=>v?.name&&v.name===entry?.name)||{},entry)):edited;
  if(!live||typeof live!=='object'||!edited||typeof edited!=='object')return edited;
  const result={...edited};
  for(const [k,v] of Object.entries(live)){
    if(['managedFields','annotations','data','binaryData','stringData'].includes(k)||(k==='value'&&typeof live.name==='string'))result[k]=v;
    else if(k in result)result[k]=preserve(v,result[k]);
  }
  return result;
}
function createServer({username=process.env.KUBE_UI_USERNAME,password=process.env.KUBE_UI_PASSWORD,config=process.env.KUBE_UI_KUBECONFIG||'',editing=process.env.KUBE_UI_ALLOW_EDIT==='true',api=backend}={}){
  if(!username||!password||password.length<16)throw Error('Set KUBE_UI_USERNAME and KUBE_UI_PASSWORD (at least 16 characters)');
  const expected=digest('Basic '+Buffer.from(username+':'+password).toString('base64'));
  let active=0;
  const files={'/':'index.html','/style.css':'style.css','/graph.js':'graph.js','/renderer.js':'renderer.js','/web-bridge.js':'web-bridge.js'};
  return http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
    const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
    if(req.url==='/healthz'&&req.method==='GET'){send(200,{ok:true});return}
    if(!timingSafeEqual(digest(req.headers.authorization||''),expected)){res.setHeader('WWW-Authenticate','Basic realm="KubeTopology", charset="UTF-8"');send(401,{error:'Authentication required'});return}
    let url;try{url=new URL(req.url,'http://localhost')}catch{send(400,{error:'Invalid request URL'});return}
    const mutation=['/api/validate','/api/apply'].includes(url.pathname);
    if((mutation&&req.method!=='POST')||(!mutation&&req.method!=='GET')){send(405,{error:'Method not allowed'});return}
    if(mutation&&(!editing||req.headers['x-kube-ui']!=='edit'||(req.headers.origin&&!['http://'+req.headers.host,'https://'+req.headers.host].includes(req.headers.origin)))){send(403,{error:'Editing disabled or request origin rejected'});return}
    if(files[url.pathname]){
      try{let text=await fs.readFile(path.join(__dirname,files[url.pathname]),'utf8');if(url.pathname==='/')text=text.replace('<script defer src="renderer.js">','<script defer src="web-bridge.js"></script><script defer src="renderer.js">');res.writeHead(200,{'Content-Type':url.pathname.endsWith('.css')?'text/css':url.pathname.endsWith('.js')?'text/javascript':'text/html'});res.end(text)}catch{send(500,{error:'Unable to serve application'})}return;
    }
    if(!mutation&&!['/api/contexts','/api/snapshot','/api/resource'].includes(url.pathname)){send(404,{error:'Not found'});return}
    if(active>=2){send(429,{error:'Server busy; retry shortly'});return}
    active++;
    try{
      const contexts=await api.contexts(config);
      if(url.pathname==='/api/contexts'){send(200,{contexts,generation:0,editing});return}
      let input={};
      if(mutation){let body='';for await(const chunk of req){body+=chunk;if(body.length>2000000){send(413,{error:'Manifest too large'});return}}input=JSON.parse(body)}
      const context=mutation?input.context:url.searchParams.get('context');if(!contexts.includes(context)){send(400,{error:'Unknown context'});return}
      if(url.pathname==='/api/snapshot'){const data=await api.snapshot(config,context);send(200,{...data,items:redact(data.items),editable:[]});return}
      const identity=mutation?{context,resource:input.resource,name:input.name,namespace:input.namespace}:{context,resource:url.searchParams.get('resource'),name:url.searchParams.get('name'),namespace:url.searchParams.get('namespace')};
      const result=await api.resource(config,identity),YAML=require('yaml');
      const doc=YAML.parse(result.yaml);
      if(mutation){
        if(!result.editable)throw Error('Read-only resource');
        const docs=YAML.parseAllDocuments(input.yaml);if(docs.length!==1||docs[0].errors.length)throw Error('Expected one valid YAML document');
        const edited=docs[0].toJS({maxAliasCount:50});
        const restored=preserve(doc,edited);
        if(JSON.stringify(restored).includes('[redacted]'))throw Error('A redacted field could not be safely restored. Keep container and environment variable names unchanged.');
        send(200,await api.edit(config,{...identity,yaml:YAML.stringify(restored)},url.pathname==='/api/apply'));return;
      }
      send(200,{yaml:YAML.stringify(redact(doc)),editable:editing&&result.editable});
    }catch(e){send(502,{error:e.message})}finally{active--}
  });
}
if(require.main===module){const server=createServer();server.requestTimeout=30000;server.headersTimeout=10000;server.listen(Number(process.env.PORT||8080),process.env.HOST||'127.0.0.1',()=>console.log('KubeTopology server started (editing is operator-controlled)'))}
module.exports={createServer,redact,preserve};

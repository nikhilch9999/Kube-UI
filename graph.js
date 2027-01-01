'use strict';
const KubeGraph = (function graphLibrary(){
  const name=o=>o.metadata?.name||'', ns=o=>o.metadata?.namespace||'', uid=o=>o.metadata?.uid||[o.kind,ns(o),name(o)].join('/');
  const control=o=>o.kind==='Node'&&Object.keys(o.metadata?.labels||{}).some(k=>['node-role.kubernetes.io/control-plane','node-role.kubernetes.io/master'].includes(k));
  const component=o=>o.kind==='Pod'&&ns(o)==='kube-system'&&['kube-apiserver','etcd','kube-scheduler','kube-controller-manager'].find(k=>name(o)===k||name(o).startsWith(k+'-'));
  const pool=o=>{const l=o.metadata?.labels||{};return l['eks.amazonaws.com/nodegroup']||l['cloud.google.com/gke-nodepool']||l['kubernetes.azure.com/agentpool']||l.agentpool||l['karpenter.sh/nodepool']||'Unclassified workers'};
  const ready=o=>{if(o.kind==='Pod')return o.status?.conditions?.some(c=>c.type==='Ready'&&c.status==='True')?'ready':o.status?.phase==='Succeeded'?'complete':'attention';if(o.kind==='Node')return o.status?.conditions?.some(c=>c.type==='Ready'&&c.status==='True')?'ready':'attention';if(['Deployment','ReplicaSet','StatefulSet'].includes(o.kind))return (o.status?.readyReplicas||0)>=(o.spec?.replicas??1)?'ready':'attention';if(o.kind==='DaemonSet')return o.status?.desiredNumberScheduled!==undefined&&o.status?.numberReady===o.status.desiredNumberScheduled?'ready':'attention';return 'unknown'};
  const lanes=['Control plane','Worker nodes','Controllers','Pods','Networking','Dependencies'];
  function lane(o){if(control(o)||component(o))return 0;if(o.kind==='Node')return 1;if(['Deployment','ReplicaSet','StatefulSet','DaemonSet','Job','CronJob','HorizontalPodAutoscaler'].includes(o.kind))return 2;if(o.kind==='Pod')return 3;if(['Service','EndpointSlice','Ingress','Gateway','HTTPRoute','NetworkPolicy'].includes(o.kind))return 4;return 5}
  function relationships(items){
    const byId=new Map(items.map(o=>[uid(o),o])), byKey=new Map(items.map(o=>[[o.kind,ns(o),name(o)].join('/'),o])), edges=[], seen=new Set();
    const get=(kind,n,space='')=>n?byKey.get([kind,space,n].join('/')):undefined;
    function add(a,b,type){if(!a||!b||uid(a)===uid(b))return;const k=[uid(a),uid(b),type].join('|');if(seen.has(k))return;seen.add(k);edges.push({from:uid(a),to:uid(b),type})}
    for(const o of items){
      const s=o.spec||{}, space=ns(o);
      for(const owner of o.metadata?.ownerReferences||[]) {const p=byId.get(owner.uid);if(p?.kind===owner.kind&&name(p)===owner.name)add(p,o,'owns')}
      if(o.kind==='Pod'){
        add(get('Node',s.nodeName),o,'scheduled');
        add(o,get('ServiceAccount',s.serviceAccountName||'default',space),'references');
        for(const v of s.volumes||[]){add(o,get('ConfigMap',v.configMap?.name,space),'references');add(o,get('PersistentVolumeClaim',v.persistentVolumeClaim?.claimName,space),'mounts');for(const p of v.projected?.sources||[])add(o,get('ConfigMap',p.configMap?.name,space),'references')}
        for(const c of [...(s.containers||[]),...(s.initContainers||[]),...(s.ephemeralContainers||[])]){for(const e of c.envFrom||[])add(o,get('ConfigMap',e.configMapRef?.name,space),'references');for(const e of c.env||[])add(o,get('ConfigMap',e.valueFrom?.configMapKeyRef?.name,space),'references')}
      }
      if(o.kind==='PersistentVolumeClaim'){add(o,get('PersistentVolume',s.volumeName),'bound');add(o,get('StorageClass',s.storageClassName),'references')}
      if(o.kind==='PersistentVolume')add(o,get('StorageClass',s.storageClassName),'references');
      if(o.kind==='EndpointSlice'){
        const svc=get('Service',o.metadata?.labels?.['kubernetes.io/service-name'],space);
        if((o.endpoints||[]).length)add(svc,o,'endpoint');
        for(const e of o.endpoints||[]){const r=e.targetRef;if(!r||r.kind!=='Pod')continue;const p=r.uid?byId.get(r.uid):get('Pod',r.name,r.namespace||space);if(p?.kind==='Pod'&&name(p)===r.name&&ns(p)===(r.namespace||space))add(o,p,e.conditions?.ready===false?'not ready':'endpoint')}
      }
      if(o.kind==='Ingress'){const refs=[s.defaultBackend,...(s.rules||[]).flatMap(r=>(r.http?.paths||[]).map(p=>p.backend))];for(const b of refs)add(o,get('Service',b?.service?.name,space),'configured route')}
      if(o.kind==='HTTPRoute'){for(const p of s.parentRefs||[])if((p.kind||'Gateway')==='Gateway'&&(p.group||'gateway.networking.k8s.io')==='gateway.networking.k8s.io')add(get('Gateway',p.name,p.namespace||space),o,'configured reference');for(const r of s.rules||[])for(const b of r.backendRefs||[])if((b.kind||'Service')==='Service'&&!b.group)add(o,get('Service',b.name,b.namespace||space),'configured reference')}
      if(o.kind==='HorizontalPodAutoscaler')add(o,get(s.scaleTargetRef?.kind,s.scaleTargetRef?.name,space),'scales');
      if(['RoleBinding','ClusterRoleBinding'].includes(o.kind)){const r=o.roleRef;if(r)add(o,get(r.kind,r.name,r.kind==='Role'?space:''),'references');for(const s of o.subjects||[])if(s.kind==='ServiceAccount')add(o,get('ServiceAccount',s.name,s.namespace||space),'references')}
    }return edges;
  }
  function view(items,{namespace='',query='',inventory=false,group=true,errors=[]}={}){
    const scoped=items.filter(o=>!namespace||!ns(o)||ns(o)===namespace), allowed=new Set(scoped.map(uid)), q=query.toLowerCase().trim(), matches=new Set(scoped.filter(o=>!q||[name(o),ns(o),o.kind].join(' ').toLowerCase().includes(q)).map(uid));
    const edges=relationships(items).filter(e=>allowed.has(e.from)&&allowed.has(e.to)&&(!q||matches.has(e.from)||matches.has(e.to)));
    const connected=new Set(edges.flatMap(e=>[e.from,e.to])), issues=new Set(diagnose(items,{errors}).map(f=>f.resource)), visible=scoped.filter(o=>connected.has(uid(o))||((inventory||issues.has(uid(o)))&&matches.has(uid(o))));
    const buckets=new Map(), remap=new Map(), nodes=[];
    for(const o of visible){
      const owner=o.metadata?.ownerReferences?.find(x=>x.controller&&x.uid);
      const key=!group?null:o.kind==='Node'?'pool:'+(control(o)?'control':pool(o)):o.kind==='Pod'?(component(o)?'component:'+component(o):owner?'pod:'+ns(o)+':'+owner.uid:null):null;
      if(!key){nodes.push({id:uid(o),members:[o],label:name(o),lane:lane(o)});continue}
      if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(o);
    }
    for(const [key,members] of buckets){const o=members[0], id=members.length>1?key:uid(o);const label=members.length===1?name(o):o.kind==='Node'?(control(o)?'Control-plane nodes':pool(o)):component(o)||o.metadata.ownerReferences.find(x=>x.controller)?.name||name(o);nodes.push({id,members,label,lane:lane(o)});for(const m of members)remap.set(uid(m),id)}
    const unique=new Map();for(const e of edges){const from=remap.get(e.from)||e.from,to=remap.get(e.to)||e.to;if(from===to)continue;const k=[from,to,e.type].join('|');const old=unique.get(k);unique.set(k,{from,to,type:e.type,count:(old?.count||0)+1})}
    return {nodes,edges:[...unique.values()],visible:visible.length,hidden:scoped.length-visible.length};
  }
  function diagnose(items,{errors=[]}={}){
    const findings=[], available=r=>!errors.some(e=>e.startsWith(r+':'));
    const add=(o,code,evidence,check)=>findings.push({resource:uid(o),code,evidence,check});
    for(const o of items){
      const s=o.status||{};
      if(o.kind==='Pod'){
        for(const c of [...(s.initContainerStatuses||[]),...(s.containerStatuses||[])]){
          const state=c.state?.waiting||c.state?.terminated;
          if(state?.reason&&state.reason!=='Completed')add(o,state.reason,c.name+': '+(state.message||state.reason),'Inspect container logs, events, image configuration and resource limits.');
        }
        for(const c of s.conditions||[])if(c.status==='False'&&['PodScheduled','Initialized','Ready'].includes(c.type))add(o,c.reason||c.type,c.message||c.type+' is False','Inspect pod events and the affected container or scheduling constraints.');
        if(s.phase==='Pending'&&!findings.some(f=>f.resource===uid(o)))add(o,'PodPending','Pod phase is Pending; this snapshot contains no more specific failure reason.','Inspect pod events, scheduling, image pulls and volume attachments.');
      }
      if(o.kind==='Node')for(const c of s.conditions||[])if((c.type==='Ready'&&c.status!=='True')||(['MemoryPressure','DiskPressure','PIDPressure'].includes(c.type)&&c.status==='True'))add(o,c.reason||c.type,c.message||c.type+': '+c.status,'Inspect node conditions, capacity and kubelet events.');
      if(['Deployment','StatefulSet','DaemonSet','Job','Gateway','HTTPRoute'].includes(o.kind)){
        const conditions=[...(s.conditions||[]),...(s.parents||[]).flatMap(p=>p.conditions||[])];
        for(const c of conditions){
          const observed=c.observedGeneration??s.observedGeneration;if(observed!==undefined&&observed<(o.metadata?.generation||0))continue;
          if((['Available','Accepted','ResolvedRefs','Programmed'].includes(c.type)&&c.status==='False')||(c.type==='Progressing'&&c.status==='False')||(c.type==='Failed'&&c.status==='True'))add(o,c.reason||c.type,c.message||c.type+': '+c.status,'Inspect this resource’s status and related events; resolve the reported condition.');
        }
      }
      if(o.kind==='Ingress'&&available('services')){
        const refs=[o.spec?.defaultBackend,...(o.spec?.rules||[]).flatMap(r=>(r.http?.paths||[]).map(p=>p.backend))];
        for(const b of refs)if(b?.service?.name&&!items.some(p=>p.kind==='Service'&&ns(p)===ns(o)&&name(p)===b.service.name))add(o,'MissingBackendService','Configured backend Service '+b.service.name+' was not found in '+ns(o),'Correct the backend name or create the intended Service.');
      }
      if(o.kind==='PersistentVolumeClaim'&&s.phase==='Pending')add(o,'VolumePending','PersistentVolumeClaim is Pending','Check StorageClass, provisioner events, requested capacity and access modes.');
      if(o.kind==='Service'&&o.spec?.type!=='ExternalName'&&Object.keys(o.spec?.selector||{}).length){
        const pods=items.filter(p=>p.kind==='Pod'&&ns(p)===ns(o)&&Object.entries(o.spec.selector).every(([k,v])=>p.metadata?.labels?.[k]===v));
        if(available('pods')&&!pods.length)add(o,'NoMatchingPods','No discovered pod matches '+JSON.stringify(o.spec.selector),'Compare the Service selector with pod labels and check whether its workload is intentionally scaled to zero.');
        const slices=items.filter(e=>e.kind==='EndpointSlice'&&ns(e)===ns(o)&&e.metadata?.labels?.['kubernetes.io/service-name']===name(o));
        if(available('endpointslices.discovery.k8s.io')&&pods.length&&!slices.some(e=>(e.endpoints||[]).some(p=>p.conditions?.ready!==false)))add(o,'NoReadyEndpoints','No ready backend endpoint in the current EndpointSlice snapshot','Inspect pod readiness and EndpointSlice reconciliation. This does not prove a network failure.');
      }
      if(o.kind==='Event'&&o.type==='Warning'){
        const target=items.find(p=>uid(p)===o.involvedObject?.uid);
        if(target)add(target,o.reason||'WarningEvent',(o.message||'Warning event')+' (historical event; may be resolved)','Compare the event timestamp with current status before taking action.');
      }
    }
    return findings;
  }
  function demo(){
    const make=(kind,n,space='',spec={},extra={})=>({apiVersion:'v1',kind,metadata:{name:n,namespace:space||undefined,uid:kind+'/'+space+'/'+n},spec,...extra});
    const items=[], ok={conditions:[{type:'Ready',status:'True'}]};
    for(let i=0;i<17;i++){const n=make('Node',i===0?'controlplane':'worker-'+String(i).padStart(2,'0'));n.metadata.labels=i===0?{'node-role.kubernetes.io/control-plane':''}:{'eks.amazonaws.com/nodegroup':'general'};n.status=ok;items.push(n)}
    for(const c of ['kube-apiserver','etcd','kube-scheduler','kube-controller-manager'])items.push(make('Pod',c+'-controlplane','kube-system',{nodeName:'controlplane'},{status:ok}));
    const d=make('Deployment','frontend','default',{replicas:24},{status:{readyReplicas:23}}), r=make('ReplicaSet','frontend-7df','default',{replicas:24},{status:{readyReplicas:23}});r.metadata.ownerReferences=[{kind:d.kind,name:name(d),uid:uid(d),controller:true}];items.push(d,r);
    const svc=make('Service','frontend-svc','default'), cm=make('ConfigMap','frontend-config','default'), sa=make('ServiceAccount','default','default');items.push(svc,cm,sa,make('Service','unused-service','default'));
    const slice=make('EndpointSlice','frontend-svc-abc','default');slice.metadata.labels={'kubernetes.io/service-name':name(svc)};slice.endpoints=[];items.push(slice,make('Ingress','frontend','default',{rules:[{http:{paths:[{backend:{service:{name:name(svc),port:{number:80}}}}]}}]}));
    for(let i=0;i<24;i++){const p=make('Pod','frontend-7df-'+String(i+1).padStart(2,'0'),'default',{nodeName:'worker-'+String(i%16+1).padStart(2,'0'),volumes:[{configMap:{name:name(cm)}}]},{status:i===23?{phase:'Pending'}:ok});p.metadata.ownerReferences=[{kind:r.kind,name:name(r),uid:uid(r),controller:true}];items.push(p);slice.endpoints.push({targetRef:{kind:'Pod',name:name(p),namespace:ns(p),uid:uid(p)},conditions:{ready:i!==23}})}
    return items;
  }
  return {name,ns,uid,control,component,pool,ready,lanes,lane,relationships,view,diagnose,demo};
})();
if(typeof module!=='undefined')module.exports=KubeGraph;

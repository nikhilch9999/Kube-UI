'use strict';
window.kubeDesktop={
  web:true,readOnly:true,
  async request(route,data={}){const response=await fetch('/api/'+route+'?'+new URLSearchParams(data),{credentials:'same-origin',cache:'no-store'});const body=await response.json();if(!response.ok)throw Error(body.error||'Request failed');return body},
  async contexts(){const result=await this.request('contexts');this.readOnly=!result.editing;return result},
  async mutate(route,data){const response=await fetch('/api/'+route,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Kube-UI':'edit'},body:JSON.stringify(data)});const body=await response.json();if(!response.ok)throw Error(body.error||'Request failed');return body},
  validate(data){return this.mutate('validate',data)},
  apply(data){if(!window.confirm('Apply changes to '+data.context+' / '+data.namespace+' / '+data.name+'?'))return Promise.reject(Error('Cancelled'));return this.mutate('apply',data)},
  snapshot(data){return this.request('snapshot',data)},
  resource(data){return this.request('resource',data)}
};

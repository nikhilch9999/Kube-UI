'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{manifest}=require('../backend.cjs');
const live={apiVersion:'apps/v1',kind:'Deployment',metadata:{name:'api',namespace:'default',uid:'uid',resourceVersion:'7'},spec:{replicas:1}};
test('edits accept changed spec but discard status and managed fields',()=>{const edited=structuredClone(live);edited.spec.replicas=2;edited.status={readyReplicas:2};edited.metadata.managedFields=[];const result=manifest(live,JSON.stringify(edited));assert.equal(result.spec.replicas,2);assert.equal(result.status,undefined);assert.equal(result.metadata.managedFields,undefined)});
for(const key of ['name','namespace','uid','resourceVersion'])test('edits reject changed '+key,()=>{const edited=structuredClone(live);edited.metadata[key]='changed';assert.throws(()=>manifest(live,JSON.stringify(edited)),/Identity changed or resource is stale/)});
for(const key of ['kind','apiVersion'])test('edits reject changed '+key,()=>{const edited=structuredClone(live);edited[key]='changed';assert.throws(()=>manifest(live,JSON.stringify(edited)),/Cannot change/)});
test('edits reject invalid or multiple documents',()=>{for(const text of ['bad: [','kind: Pod\n---\nkind: Service','null'])assert.throws(()=>manifest(live,text))});

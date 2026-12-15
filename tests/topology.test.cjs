const {test}=require('node:test'),assert=require('node:assert/strict'),G=require('../graph.js');
const items=G.demo();
test('connected-only excludes isolated service',()=>assert.equal(G.view(items).hidden,1));
test('pod and worker groups preserve counts',()=>{const v=G.view(items);assert.ok(v.nodes.some(n=>n.members.length===24));assert.ok(v.nodes.some(n=>n.members.length===16))});
test('no speculative service links',()=>assert.ok(!G.relationships(items).some(e=>e.from.includes('unused-service'))));
test('inventory opt-in',()=>assert.equal(G.view(items,{inventory:true}).hidden,0));
test('not-ready endpoints are distinct',()=>assert.ok(G.relationships(items).some(e=>e.type==='not ready')));
test('namespace filter excludes unrelated pods',()=>assert.ok(G.view(items,{namespace:'default'}).nodes.every(n=>n.members.every(o=>G.ns(o)!=='kube-system'))));

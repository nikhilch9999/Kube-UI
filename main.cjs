'use strict';
const {app,BrowserWindow,ipcMain,session,dialog}=require('electron');
const path=require('node:path'),{pathToFileURL}=require('node:url'),k=require('./backend.cjs');
const page=pathToFileURL(path.join(__dirname,'index.html')).href;
let win,config='',generation=0;
function handle(channel,fn){ipcMain.handle(channel,async(e,d)=>{if(!win||e.sender!==win.webContents||e.senderFrame!==e.sender.mainFrame||e.senderFrame.url!==page)throw Error('Unauthorized renderer');return fn(d||{})})}
function check(d){if(d.generation!==generation)throw Error('Kubeconfig changed; reconnect');return config}
function create(){win=new BrowserWindow({width:1500,height:950,minWidth:920,minHeight:620,title:'KubeTopology',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());win.loadFile('index.html')}
app.whenReady().then(()=>{
 session.defaultSession.setPermissionRequestHandler((_wc,_p,cb)=>cb(false));session.defaultSession.setPermissionCheckHandler(()=>false);
 handle('k8s:contexts',async()=>({contexts:await k.contexts(config),generation}));
 handle('k8s:choose',async()=>{const confirm=await dialog.showMessageBox(win,{type:'warning',buttons:['Cancel','Choose trusted kubeconfig'],defaultId:0,cancelId:0,message:'Only open a kubeconfig you trust. Authentication plugins can execute local programs.'});if(confirm.response!==1)return null;const f=await dialog.showOpenDialog(win,{properties:['openFile']});if(f.canceled)return null;const candidate=f.filePaths[0];const contexts=await k.contexts(candidate);config=candidate;generation++;return {contexts,generation}});
 handle('k8s:snapshot',d=>k.snapshot(check(d),d.context));handle('k8s:resource',d=>k.resource(check(d),d));handle('k8s:validate',d=>k.edit(check(d),d,false));
 handle('k8s:apply',async d=>{const chosen=check(d);const answer=await dialog.showMessageBox(win,{type:'warning',buttons:['Cancel','Apply'],defaultId:0,cancelId:0,message:'Apply to a real Kubernetes cluster?',detail:'Context: '+d.context+'\nResource: '+d.resource+' '+d.namespace+'/'+d.name});if(answer.response!==1)throw Error('Cancelled');check(d);return k.edit(chosen,d,true)});
 create();app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)create()});
});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});

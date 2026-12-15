const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('kubeDesktop',{contexts:()=>ipcRenderer.invoke('k8s:contexts'),choose:()=>ipcRenderer.invoke('k8s:choose'),snapshot:d=>ipcRenderer.invoke('k8s:snapshot',d),resource:d=>ipcRenderer.invoke('k8s:resource',d),validate:d=>ipcRenderer.invoke('k8s:validate',d),apply:d=>ipcRenderer.invoke('k8s:apply',d)});

# Kube-UI / KubeTopology
UI for Kubernetes by NC TechWork. Local-first Electron desktop explorer for Windows and macOS, with a static web demo.

## Quick start
Install Node.js 22+ and kubectl. Authenticate to your cluster with your existing local tools. From the repo:
```sh
npm install
npm test
npm start
```
Choose a context from your default kubeconfig or choose a trusted kubeconfig file with the native file picker, then Connect. The app does not change your default context. Authentication exec plugins can run local programs, so never import an untrusted kubeconfig. No credential upload or external backend.

## KodeKloud test
Start a lab, and on the lab terminal run kubectl get nodes and kubectl config current-context. A lab-local kubeconfig is not necessarily reachable from your Mac. Only use a lab-supported remote API endpoint or authorized tunnel if available. Transfer a trusted kubeconfig privately to your Mac (including any needed CA/client files; embedded credentials are also sensitive). Do not commit it or share it in chat. On the Mac:
```sh
kubectl --kubeconfig /path/to/lab-kubeconfig config get-contexts
kubectl --kubeconfig /path/to/lab-kubeconfig --context YOUR_CONTEXT get nodes
```
If this succeeds, open the same file in the app. If the server is a private or localhost address inside the lab, direct access will not work without authorized connectivity. Do not disable TLS verification or expose the API publicly. A local kind or minikube cluster is an alternative.

## Current features
- Left-to-right lanes: control plane, worker nodes, controllers, pods, networking, dependencies.
- Connected-only default; optional standalone inventory. API ownership, node assignment, EndpointSlice associations, and explicit references; no guessed traffic links.
- Node pools and controller-owned pod groups with 12-member pagination and attention-first sorting.
- Namespace and search filters, zoom, health counts, periodic snapshots (15 seconds, no overlapping polling).
- Resource YAML inspection. Editing is opt-in, restricted to supported types, uses resourceVersion checks, server-side dry-run and native confirmation before replace.
- Demo is read-only; web demo can be served as static files (index.html, style.css, graph.js, renderer.js). Live API access requires desktop.
- Read permissions follow kubectl RBAC. Missing APIs and authorization errors can limit the view.

## Packages
```sh
npm run dist:mac
npm run dist:win
```
Build on the corresponding OS. GitHub Actions is configured to build unsigned macOS Intel/Apple Silicon and Windows x64 installers on main pushes; artifacts appear on the Actions run when successful. Public release, signing/notarization, dependency lockfile and automatic updates are pending.

## Limitations / next
This is an early development build. Fixed resource kinds, snapshot polling, no metrics or measured traffic. Secret values are deliberately excluded; Secret discovery is not implemented. Managed control planes may be inaccessible and are never fabricated. EndpointSlice associations do not prove traffic. Gateway reference edges do not prove acceptance or routing. Group expansion paginates already fetched data; actual large-cluster streaming is future work. Node-local kubelet, runtime and CNI internals need further discovery. Live lab testing and browser/desktop validation remain necessary. Test edits on disposable resources only.

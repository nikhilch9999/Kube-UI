# Kube-UI / KubeTopology
UI for Kubernetes by NC TechWork. Electron desktop explorer for Windows and macOS, plus a self-hosted browser UI for Kubernetes/Helm deployments. No SaaS or cloud account is required.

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
- Resource YAML inspection and opt-in editing in desktop and server modes. Supported types use identity/resourceVersion checks, server-side dry-run, and confirmation before replace. Every Apply performs another dry-run.
- Evidence-based findings for container failures, unschedulable/not-ready pods, node pressure, current controller/Gateway conditions, pending volumes, Services with no selector-matching pods, no ready endpoints, missing Ingress Services, and historical warning events. Isolated resources with findings remain visible.
- Static files still provide a read-only demo. The authenticated Node server provides live browser access.
- Read permissions follow kubectl RBAC. Missing APIs and authorization errors can limit the view.

## Install inside Kubernetes

Requirements: Docker (or a compatible image builder), Helm 3+, kubectl, registry push/pull access, and permission to create the chart's cluster-scoped RBAC. The chart uses a ClusterIP Service by default. Nothing is deployed automatically by cloning this repository.

### 1. Build and publish the image

Replace the image placeholder with your own registry/repository. GCP Artifact Registry can be used after configuring its Docker authentication and the cluster's image-pull permissions. Choose a kubectl build argument within one minor version of your API server; the default is v1.35.0.

```sh
export IMAGE='REGISTRY/PROJECT/kube-ui:0.5.0'
docker build --build-arg KUBECTL_VERSION=v1.35.0 -t "$IMAGE" .
docker push "$IMAGE"
```

### 2. Create authentication and install

Select and verify the intended kubectl context first. Create a namespace if it does not already exist. Prepare two private files outside the repository: one containing a username, the other a randomly generated password of at least 16 characters, with no trailing newline. Provision these using your organization's secret-management process; do not commit them or put passwords in Helm values, command arguments, screenshots, or chat.

```sh
kubectl config current-context
kubectl create namespace kube-ui
kubectl -n kube-ui create secret generic kube-ui-auth \
  --from-file=username=/secure/path/username \
  --from-file=password=/secure/path/password
helm upgrade --install topology ./charts/kube-ui --namespace kube-ui \
  --set-string image.repository="${IMAGE%:*}" \
  --set-string image.tag="${IMAGE##*:}" \
  --set auth.existingSecret=kube-ui-auth
kubectl -n kube-ui rollout status deployment/topology-kube-ui
```

The chart creates a dedicated ServiceAccount with get/list permissions for the explicitly supported kinds, never Secrets. It discovers the installation cluster using its projected ServiceAccount credentials. Editing is disabled by default. The authentication Secret must contain `username` and `password`; restart the Deployment after rotating environment-backed credentials.

### 3. Open the UI in your browser (recommended first access)

```sh
kubectl -n kube-ui port-forward service/topology-kube-ui 8080:8080
```

Keep that command running, then open `http://127.0.0.1:8080` in your browser. Sign in with the credentials you provisioned, select `in-cluster`, and click **Connect**. The browser runs on your laptop; no remote browser session or Electron installation is needed. Each teammate can port-forward using their own authorized Kubernetes access and sign into the app. Never use `--address=0.0.0.0` to share an unencrypted port-forward.

### 4. Optional shared HTTPS URL

For team-wide browser access without port-forwarding, configure an Ingress controller, DNS, and a valid TLS Secret in `kube-ui` first. Set `UI_HOST`, `INGRESS_CLASS`, and `TLS_SECRET` to your actual settings. Reuse the image/auth settings on every Helm upgrade:

```sh
helm upgrade --install topology ./charts/kube-ui --namespace kube-ui \
  --set-string image.repository="${IMAGE%:*}" \
  --set-string image.tag="${IMAGE##*:}" \
  --set auth.existingSecret=kube-ui-auth \
  --set ingress.enabled=true \
  --set-string ingress.className="$INGRESS_CLASS" \
  --set-string ingress.host="$UI_HOST" \
  --set-string ingress.tlsSecretName="$TLS_SECRET"
```

Open your configured HTTPS hostname and sign in. The chart requires TLS settings when Ingress is enabled, but your controller must also enforce HTTPS-only access or redirect HTTP before forwarding requests. Do not expose the HTTP Service through a public LoadBalancer. Prefer private access/VPN or an identity-aware reverse proxy for teams; network restrictions, rate limiting, certificate provisioning, and DNS are operator responsibilities. The default Basic authentication is a shared operator identity, **not** per-user Kubernetes authorization, OIDC, multi-tenant isolation, or a SaaS security boundary. All signed-in users can read every configured cluster; when editing is enabled, they can use its configured write permissions too.

### 5. Optional YAML editing

Add `--set editing.enabled=true` to the same Helm command, retaining all your image/auth/Ingress settings. This enables the server endpoints and adds only `update` RBAC for Deployments, StatefulSets, DaemonSets, Services, ConfigMaps, Ingresses, NetworkPolicies, Gateways, and HTTPRoutes. Workload editing is powerful: only trusted cluster administrators should receive editor access. In the UI, check **Enable YAML editing**, inspect and edit the YAML, click **Validate**, then **Apply** and confirm. A concurrent resource change rejects stale edits; reopen the resource to reload and reapply your changes. No automatic fixes, creates, deletes, pod exec, or Secret editing are provided.

Web manifests omit annotations, managed fields, ConfigMap data/binaryData and other `data`/`stringData` fields; literal named `value` fields such as environment values are redacted. Existing protected fields are restored server-side on edits, not overwritten by placeholders. Editing these protected fields requires your normal trusted cluster tools. Renaming entries containing redacted values may be rejected rather than risk writing placeholders. This is targeted redaction, not a guarantee that arbitrary CRD fields, command arguments, events or other metadata contain no sensitive information. Only expose this application to trusted operators. Desktop YAML uses your local kubectl permissions and is not web-redacted.

### Multiple clusters

Create a trusted, dedicated kubeconfig with only the contexts and permissions you intend to expose to app users. Embed the required CA/client files or mount their references in a custom deployment; never disable TLS verification. Store it as a Kubernetes Secret with a key named `config`, then add `--set kubeconfig.existingSecret=YOUR_SECRET_NAME` to the Helm command. The chart switches from local ServiceAccount discovery to that mounted kubeconfig and does not grant local cluster RBAC. Select a context in the UI to switch clusters; the app never changes the kubeconfig's current context. This is context switching, not an aggregated cross-cluster topology.

The Pod must have authorized network connectivity to each API endpoint. Authentication exec plugins run on the server, not in the browser: use only operator-trusted kubeconfigs, and build/install required plugins explicitly into your image. The stock image includes kubectl but not `gke-gcloud-auth-plugin`, `gcloud`, or other cloud login tools. GKE deployment is a future target, not a verified integration in this change.

## Run the live browser server locally

Install Node.js 22+, kubectl, and dependencies with `npm ci --omit=dev`. Provision `KUBE_UI_USERNAME` and `KUBE_UI_PASSWORD` through your environment/secret tooling, optionally set `KUBE_UI_KUBECONFIG` to a trusted file, then run `npm run start:web`. It listens on loopback port 8080 by default. `KUBE_UI_ALLOW_EDIT=true` enables editing, still subject to Kubernetes RBAC. The container binds to all Pod interfaces so the ClusterIP Service can reach it. Use TLS at your proxy for any remote deployment.

## Verification

```sh
npm ci
npm test
npm run check
helm lint charts/kube-ui --set auth.existingSecret=test-auth
helm template test charts/kube-ui --set auth.existingSecret=test-auth
helm template test charts/kube-ui --set auth.existingSecret=test-auth \
  --set editing.enabled=true --set ingress.enabled=true \
  --set ingress.host=topology.example.com --set ingress.tlsSecretName=test-tls
docker build -t kube-ui:0.5.0 .
```

Automated tests cover topology/diagnostic rules, authentication, redaction/preservation, editing opt-in, cross-origin write rejection, and manifest identity/staleness validation. These do not replace a disposable-cluster test of real RBAC, dry-run, edit conflicts, connectivity, and TLS. Container and live-cluster verification must be performed in an environment with Docker and a selected test cluster. A browser smoke test against a mock backend exercised context connection, YAML viewing, edit opt-in, validation feedback, and the Apply confirmation dialog. macOS Intel and Apple Silicon unsigned installers were built locally; Windows builds run in CI.

At implementation time, `npm audit --omit=dev` reported no vulnerabilities, while the desktop build-tool dependency chain reported 8 advisories (7 moderate, 1 high). No forced downgrade or security-policy bypass was applied. Review and remediate those build-tool dependencies before treating the desktop distribution pipeline as production-ready. Web CI builds the container on GitHub and smoke-tests kubectl, read-only-filesystem startup, health checks, and authenticated UI access with ephemeral test credentials; it does not publish an image or deploy a cluster.

## Packages
```sh
npm run dist:mac
npm run dist:win
```
Build on the corresponding OS. GitHub Actions is configured to build unsigned macOS Intel/Apple Silicon and Windows x64 installers on main pushes; download the matching installer from a successful Actions run's artifacts. Signing/notarization, public releases and automatic updates are pending; follow your organization's unsigned-app policy rather than disabling OS protections. Every desktop user installs kubectl and any required cloud authentication plugins locally, authenticates normally, then chooses their own trusted kubeconfig/context and clicks Connect. The desktop build includes the same diagnostic rules and opt-in YAML editing without needing a hosted backend. Dependencies are locked with package-lock.json.

## Limitations / next
This is an early development build. Fixed resource kinds, snapshot polling, no metrics or measured traffic. Secret values are deliberately excluded; Secret discovery is not implemented. Managed control planes may be inaccessible and are never fabricated. EndpointSlice associations do not prove traffic. Gateway reference edges do not prove acceptance or routing. Group expansion paginates already fetched data; actual large-cluster streaming is future work. Node-local kubelet, runtime and CNI internals need further discovery. Live lab testing and browser/desktop validation remain necessary. Test edits on disposable resources only.

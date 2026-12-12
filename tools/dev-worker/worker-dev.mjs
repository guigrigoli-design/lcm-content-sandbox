import runtime from "./tools/dev-worker/runtime.cjs";
import snapshot from "./private-server/snapshot.json";
export default runtime.createWorker(snapshot);

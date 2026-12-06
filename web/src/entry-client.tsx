import { render } from "preact";
import { App } from "./app";
import { drainQueueOnOpen } from "./lib/api";

// events queued on a dead line strand unless the page drains them on open:
// a fresh load never fires the `online` event the original drain path rides on
drainQueueOnOpen();
render(<App />, document.body);

import { eveChannel } from "eve/channels/eve";
import { localDev, vercelOidc } from "eve/channels/auth";

// Private by default. vercelOidc() accepts only tokens minted for this Vercel project
// (the eve TUI signed in to Sterling's team, and this deployment's own runtime).
// localDev() only works under `eve dev`. Anything else gets a 401: there is no anonymous access.
export default eveChannel({
  auth: [vercelOidc(), localDev()],
});

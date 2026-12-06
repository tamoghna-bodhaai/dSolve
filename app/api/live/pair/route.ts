import { networkInterfaces } from "node:os";
import { HttpError, handle, json, readJson } from "@/lib/http";
import { liveContext } from "@/lib/live-route";
import { phoneCode } from "@/lib/live-session";

/** The link that turns a phone into this session's camera. Shown as a QR code. */
export const POST = handle(async (req) => {
  const body = await readJson<{ solveId?: unknown }>(req, 1024);
  const { user, solveId } = await liveContext(req, body.solveId, "study");
  const code = await phoneCode(user.userId, solveId);
  if (!code) throw new HttpError(409, "Start the live session first.");
  // After the # so the code never reaches a server log.
  return json({ path: `/cam#${code}`, origin: devOrigin() });
});

/**
 * In development the laptop is on localhost, which means nothing to a phone,
 * and phones only allow the camera over HTTPS. `npm run dev:phone` serves both.
 */
function devOrigin(): string | null {
  if (process.env.NODE_ENV === "production") return null;
  const lan = Object.entries(networkInterfaces())
    .filter(([name]) => !/^(docker|br-|veth|virbr)/.test(name))
    .flatMap(([, a]) => a ?? [])
    .find((a) => a.family === "IPv4" && !a.internal);
  return lan ? `https://${lan.address}:3443` : null;
}

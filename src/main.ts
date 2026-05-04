import "./style.css";
import { tracksApi } from "./api";
import { AuthUI } from "./auth-ui";
import { MusicPlayerUI } from "./player/ui";

const app = document.querySelector<HTMLDivElement>("#app")!;

async function main(): Promise<void> {
  // Show auth UI - it auto-restores session if token exists
  const auth = new AuthUI(app);
  const user = await auth.waitForLogin();

  // Initialize player with user context
  const player = new MusicPlayerUI(app, user.username);
  await player.init();

  // Fetch server tracks and merge with local
  try {
    const serverTracks = await tracksApi.list();
    if (serverTracks.length > 0) {
      player.mergeServerTracks(serverTracks);
    }
  } catch {
    console.warn("Server unreachable, running with local tracks only");
  }
}

void main();

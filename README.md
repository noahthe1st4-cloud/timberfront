# Timberfront

Gorillas against capuchins in a war over one giant fallen log. Free, online, and playable in a Quest 3 or 3S headset or on a PC. Nothing to install.

![Fighting inside the log](screenshots/log.jpg)

## Put it online with GitHub Pages

1. Make a new **public** repository on GitHub.
2. Upload everything in this folder, with `index.html` at the top level.
3. In the repository, open **Settings > Pages**, choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.
4. After a minute or two the game is live at `https://YOUR-NAME.github.io/YOUR-REPO/`.

## Play on Quest 3 or 3S

1. Open that link in the headset's **Browser** app.
2. Press **Play online**, or type a friend's room code and press **Join**.
3. Press **Enter VR**.

| Control | Does |
| --- | --- |
| Push the ground backwards | Run |
| Push down fast with both hands | Jump |
| Press on a wall, tree or the log and pull down | Climb |
| Right stick | Turn |
| Right trigger | Fire |
| Left grip near the barrel | Steady the gun with both hands |
| Left grip on a helmet or vest | Pick it up. Let go at your head or chest to wear it |
| A | Drop the empty mag. Grip at your chest for a new one and push it into the gun |
| B | Switch between rifle, shotgun and pistol |
| X | Hold a grenade. Swing and let go to throw |

If moving with your arms makes you feel sick, set **VR movement** to **Thumbsticks** in the menu. Then the left stick moves you, right stick up jumps, and gripping a surface climbs.

## Play on a PC

WASD to move, Shift to run, Space to jump, C to crouch. Left mouse fires and right mouse aims. R reloads, 1 2 3 pick a weapon, G throws a grenade, Tab shows scores. Hold E at the table in your base to put on your helmet and vest.

## Playing together

- Add `?play` to the game's address to skip the menu and go straight into a public match.

- **Play online** joins an open public match, or starts one.
- **Make a private room** gives you a code and an invite link.
- Up to 10 people can play. Bots fill the empty places.
- The first player's browser runs the match. If they leave, it ends for everyone, so the host should keep the game open.
- Players connect directly to each other, using the free PeerJS service to find each other. That means players' internet addresses are visible to the others in the match, and some school or work networks may block it.

## Using Sketchfab models

See [sketchfab/README.md](sketchfab/README.md).

## Run it on your own computer

It needs a small web server, because browsers block modules opened straight from disk: `npx serve` in this folder works.

Credits and licences are in [CREDITS.md](CREDITS.md).

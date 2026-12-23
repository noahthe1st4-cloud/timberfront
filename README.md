# Timberfront

A VR game for Quest 3 and 3S. Gorillas fight capuchins in a forest of climbable trees, towers and rope bridges, and everyone runs, jumps and climbs with their arms. Free, online, nothing to install.

![Gorillas and capuchins in the forest](screenshots/teams.jpg)

## Put it online with GitHub Pages

1. Make a new **public** repository on GitHub.
2. Upload everything in this folder, with `index.html` at the top level.
3. In the repository, open **Settings > Pages**, choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.
4. After a minute or two the game is live at `https://YOUR-NAME.github.io/YOUR-REPO/`.

## Play on Quest 3 or 3S

1. Open that link in the headset's **Browser** app.
2. Press **Enter VR**. You start in a cabin with two doorways.
3. Go through the left doorway to join the gorillas, or the right one for the capuchins.

| Control | Does |
| --- | --- |
| Push the ground backwards | Run |
| Push down fast with both hands | Jump |
| Press a hand on a wall, trunk or branch and pull down | Climb |
| Right stick | Turn |
| Right trigger | Fire. The red dot in the sight is where the shot lands |
| Left grip near the barrel | Steady the gun with both hands |
| Left grip on a helmet or vest | Pick it up. Let go at your head or chest to wear it |
| A | Drop the empty mag. Grip at your chest for a new one and push it into the gun |
| B | Switch between rifle, shotgun and pistol |
| X | Hold a grenade. Swing and let go to throw |
| Y | Hold to see the scores |

If moving with your arms makes you feel sick, set **Movement** to **Arms and left thumbstick** before you enter VR. Then the left stick moves you and right stick up jumps. Your hands still climb.

## Playing together

- **Enter VR** joins a public match unless you choose something else.
- **Make a private room** gives you a code and an invite link. Send the link, then press **Enter VR**.
- **Practice with bots** plays without other people.
- Up to 10 people can play. Bots fill the empty places, and they move with their arms too.
- The first player's browser runs the match. If they leave, it ends for everyone, so the host should keep the game open.
- Players connect directly to each other, using the free PeerJS service to find each other. That means players' internet addresses are visible to the others in the match, and some school or work networks may block it.

## Using Sketchfab models

See [sketchfab/README.md](sketchfab/README.md).

## Run it on your own computer

It needs a small web server, because browsers block modules opened straight from disk: `npx serve` in this folder works.

Credits and licences are in [CREDITS.md](CREDITS.md).

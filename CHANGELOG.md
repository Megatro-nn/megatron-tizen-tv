# Changelog

## 1.0.3

- Find subtitles online: the CC panel has a row that looks the film or episode up on SubDL and SubSource in the language chosen in Settings, and downloads the file into the app's own storage, so it is still there next time the episode is opened. One clear match is applied straight away; anything else is a list to choose from.
- New Settings: the language to look subtitles up in (default: the preferred subtitle language) and a free API key for each site.
- Fixed: a song stopped past 90% was marked watched; only a video is now.
- Fixed: a file that failed to play and was skipped in the background was marked watched.
- Fixed: the "5 / 8" in the player's top bar counted songs and listed episodes in Recently Played; it now counts the videos of a folder only, and only when a folder is playing.

## 1.0.2

- Skip, Next and auto-play now mark the episode watched as they move on, whatever the position, so an episode skipped in its last seconds no longer sits at "almost done" with no tick. Music keeps the old rule: a track counts as watched when it plays to the end.
- A storage card in the top right of a USB folder: used, free and percent for the drive, from the numbers the TV reports. Hidden on other folders and when the TV does not report a single external drive.
- The player's top bar shows the episode's place in the folder ("5 / 8") and the file's date, like Samsung's player.

## 1.0.1

- Removed the Apple and Mux sample stream buttons from the Play URL screen.
- New "Make a new code" button in Settings, Cast from another device, and a note to keep the pairing code private.
- Settings, Cast from another device now names the Megatron Send phone app (Android and iPhone) and uses the new send page address.
- New Settings option, Clock: show the time in 24-hour (default) or 12-hour format, on every screen and in the player (clock and "ends at" time).

## 1.0.0

First Megatron release, forked from Tessel 1.37.3.

- Five USB folder views: Large icons, Small icons, Tiles, List, Details
- Sort / View toolbar; sort by name, date, size or type in both directions
- Poster covers for folders, real thumbnails for photos, line icons for every file type
- Hold OK menu: Favorites and Forget watched; the left and right keys move between tiles
- Play all / Shuffle all rows off by default
- New name, icon and app ID so it installs next to Tessel

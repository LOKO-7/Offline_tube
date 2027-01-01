<p align="center"><img src="images/icon.png" width="96" alt="Offline Tube icon"></p>
<h1 align="center">Offline Tube</h1>
<p align="center">Save YouTube audio and video on your phone and play it without internet.<br>No account needed.</p>

<table align="center">
  <tr><th width="300">iPhone</th><th width="300">Android</th></tr>
  <tr>
    <td align="center"><b><a href="https://github.com/LOKO-7/Offline_tube/releases/latest/download/OfflineTube.ipa">Download for iPhone</a></b><br><sub>OfflineTube.ipa · iOS 16 or later</sub></td>
    <td align="center"><b><a href="https://github.com/LOKO-7/Offline_tube/releases/download/android-002/OfflineTube.apk">Download for Android</a></b><br><sub>OfflineTube.apk · Android 8 or later</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="INSTALL.md">iPhone installation guide</a></td>
    <td align="center"><a href="INSTALL_ANDROID.md">Android installation guide</a></td>
  </tr>
</table>

<p align="center">
  <img src="images/home.jpg" width="200" alt="Home, with two connected playlists">
  <img src="images/playlist.jpg" width="200" alt="A playlist, with watched videos marked in green">
  <img src="images/library.jpg" width="200" alt="Library, with Continue at the top">
  <img src="images/player.jpg" width="200" alt="The audio player">
</p>
<p align="center"><sub>The videos in these screenshots are made up.</sub></p>

## What it does

- **Downloads** audio (M4A) or video from 360p to 1080p, one by one or a whole playlist, in the original language.
- **Plays offline**, also in the background, with playback speed, shuffle and queue. On iPhone, also picture in picture.
- **Shows your YouTube playlists** on Home, up to 10. They refresh when you open the app.
- **Follows channels** and lists their new videos, without Shorts.
- **Suggests videos** similar to the ones in your library.
- **Remembers** where you stopped and what you have already watched.

## iPhone

You need:

- An iPhone with iOS 16 or later.
- A Windows, Mac or Linux computer and a USB cable.
- A free Apple ID, ideally a separate one used only for this.

The app is not in the App Store. You install it with [Sidelight](https://github.com/second-light/Sidelight), a free sideloading app. Follow the [iPhone installation guide](INSTALL.md). In short: drag the `.ipa` into Sidelight, sign in with the Apple ID and press **Install**.

**The app has to be renewed every 7 days**, a limit Apple sets for free accounts. Sidelight does it for you when the computer is on and the iPhone is on the same Wi-Fi.

New versions are installed the same way, from this page.

## Android

You need a phone with Android 8 or later. No computer and no account.

Download the `.apk` on the phone, open it and allow the installation. Follow the [Android installation guide](INSTALL_ANDROID.md). There is nothing to renew, and **the app tells you when there is an update**.

## Connect a YouTube playlist

On YouTube, set the playlist to **Unlisted**. Then copy its link and paste it in **Home → Connect a playlist**. Private playlists and Watch Later can't be read without an account.

## Privacy

There is no sign-in and no tracking. The phone talks directly to YouTube, and your library stays on the phone. The Android app also checks this GitHub page for updates. The only other service is ipify.org, used to write your IP address in the app's event log, which stays on the phone unless you send it. Deleting the app deletes the library.

## If something goes wrong

| Problem | What to do |
|---|---|
| "YouTube needs a pause" | YouTube is refusing requests for a while. Leave the app open and it retries by itself. |
| Error 403 on a download | Try again later or on another network. |
| "This device already has 3 apps" (iPhone) | That is the limit of a free Apple ID. Remove one of them. |
| Something else | Open **Settings → Event log → Copy** and send the log to whoever gave you the app. It contains your IP address. |

## Good to know

This is a personal project, not affiliated with YouTube or Google. The app comes as is, with no warranty, and may stop working when YouTube changes something.

It is built with open-source libraries, listed in [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).

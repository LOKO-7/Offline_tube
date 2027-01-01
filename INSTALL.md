# Installing Offline Tube on an iPhone

You need the computer only to install the app and to renew it.

## What you need

- An iPhone with iOS 16 or later and a passcode.
- A computer (Windows, Mac or Linux) and the USB cable.
- A **separate, free Apple ID** used only for installing. If you already use AltStore or something similar, don't use the same Apple ID: the apps installed with it may stop opening.

## 1. Set up the computer

1. Download **Sidelight** from its [official page](https://github.com/second-light/Sidelight/releases/latest). On Windows, pick the file ending in `setup.exe`.
2. Install it. If Windows shows "Windows protected your PC", that is because the program is not digitally signed: choose **More info → Run anyway**.
3. Open it. If it asks for "Apple's device service", press **Set up**.

## 2. Install the app

1. Download [OfflineTube.ipa](https://github.com/LOKO-7/Offline_tube/releases/latest/download/OfflineTube.ipa) on the computer.
2. Connect the iPhone with the cable, unlock it and tap **Trust**.
3. In Sidelight, choose the phone in the top left menu.
4. Drag `OfflineTube.ipa` into the Sidelight window.
5. Press **Sign in** and use the separate Apple ID. If the code doesn't arrive, choose **Send via SMS**.
6. Turn on **Auto Refresh**, then press **Install**. Keep the cable connected until it says **Finished!**

## 3. Allow it on the iPhone

1. Go to **Settings → Privacy & Security → Developer Mode**, turn it on and restart. Confirm after the restart. The option shows up only after the app is installed.
2. If you see "Untrusted Developer", go to **Settings → General → VPN & Device Management**, pick your Apple ID and tap **Trust**.

## 4. Renew it every 7 days

Apple lets the app run for 7 days, then it has to be renewed. Sidelight does this by itself if, from time to time:

- the computer is on and Sidelight is running;
- the iPhone is unlocked and on the same Wi-Fi, or connected with the cable.

**If the app has expired, don't delete it**, or you lose everything you downloaded. Install it again on top, with the same Apple ID.

## First steps in the app

| To… | Do this |
|---|---|
| download a video | **Search** → search or paste a link → the arrow next to the video |
| choose audio or video | **Settings → Default format** |
| see a YouTube playlist | set it to **Unlisted** on YouTube, then paste its link in **Home → Connect a playlist** |
| follow a channel | **Home → Add channels → Follow** |
| delete several at once | **Library → Select** → tick them → **Delete** |
| close the mini player | swipe it sideways or down |

## Updating

Download the new `OfflineTube.ipa` and install it on top of the old one, with the same Apple ID. Your library stays.

## Installation problems

| Problem | What to do |
|---|---|
| Error **-29004** when signing in | In Sidelight: **Settings → Troubleshooting → Reset Anisette Data**, then try again |
| The code is wrong or doesn't arrive | Use **Send via SMS**. Stop after 2–3 tries, so Apple doesn't lock the account for a while |
| Sidelight doesn't see the phone | Plug the cable straight into the computer, unlock the phone and accept **Trust** |
| "This device already has 3 apps" | That is the limit of a free Apple ID. Remove one of them |

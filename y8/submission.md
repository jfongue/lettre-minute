# Y8 submission — Letter Minute

What the Developer Portal holds for the game « Letter Minute »
(developer.y8.com/games/letter_minute/edit), so a later edit starts from it.
The build and its choices are explained in `y8/README.md`.

## Builds

| Build | Version | Uploaded | Notes |
|---|---|---|---|
| 001 | 1.0.0 | 2026-11-24 | First build. Game scaling: adapts to any size or aspect ratio. Sent for review on 2026-11-25 (« In review »), tag `y8-v1.0.0`. |
| 002 | 1.1.0 | 2026-12-16 | Same scaling. Sent for review on 2026-12-16 with the new screenshots and video, tag `y8-v1.1.0`. Live since 2026-12-17. |
| 003 | 1.2.0 | 2026-12-18 | Same scaling. The game's own server from the first launch, impossible runs off the leaderboards. Live since 2026-12-21, tag `y8-v1.2.0`. |
| 004 | 1.4.0 | 2026-12-27 | Same scaling. Three new categories, the instant home, short country and city names, the mute button off the page. Sent for review the same day (« Live (Update in Review) »), tag `y8-v1.4.0`. 1.3.0 was tagged on 2026-12-21 but never reached the portal, so its notes are folded in here. |

The drop zone is a cross-origin frame: the zip is dragged in by hand, then
« Add draft build ».

## Basic Info

**Description:**

> Letter Minute is the classic categories game, made fast and played solo. A letter and a category come up (B, Animals) and you type a word that fits. Got one? A new letter and a new category arrive straight away. You have sixty seconds to find as many as you can.
>
> Every answer is checked live against a real dictionary: tens of thousands of animals, countries, cities, jobs, sports, colours, fruit and vegetables and more, with spelling mistakes forgiven on longer words. Common answers score, rare ones score more, and a streak of quick answers multiplies everything.
>
> Level up to unlock new categories and powers: see the next letter coming, freeze the clock for a few seconds, swap a category you dislike, let a typo through. Take on the weekly challenge, climb the shared leaderboards, dress your avatar and chase your own best score.
>
> At the end of each run, discover the words you could have written: the rare ones you never thought of.
>
> Playable in English, French, Spanish, German, Italian, Dutch and Portuguese.

**Instructions:**

> Keyboard: type your answer and press Enter. Tab skips to the next letter (or use the Skip button).
> Mouse / touch: tap Play, Enter and Skip; the on-screen keyboard types on phones and tablets.

| Field | Answer |
|---|---|
| Content safety | Neither blood nor casino |
| Supported platforms | Desktop, Mobile (Android & iOS: the CrazyGames page it shares already handles iOS) |
| Game features | Online Save only (Y8's cloud save, `saveData`). The game's own leaderboards and achievements do not go through Y8's SDK, so those boxes stay empty |
| AI declaration | « The game was developed with AI assistance ». Not ticked: « primarily created using generative AI », « uses AI-generated graphics, music or other assets » (confirmed: no asset of the game is AI-generated) |

## Media

Rendered by `sh scripts/y8-media.sh` into `y8/assets/`, uploaded on 2026-11-24:

| Slot | Files |
|---|---|
| Standard screenshot 760×570 | `screenshot-1…4-760x570.png`: four moments of a run |
| Widescreen 1280×720 | `widescreen-1…4-1280x720.png`: the same four |
| Landscape promo 1920×1080 | `promo-landscape-1920x1080.png` |
| Portrait promo 1080×1920 | `promo-portrait-1080x1920.png` |
| Game card promo 760×570 | `promo-card-760x570.png` |
| Gameplay video | `gameplay-1920x1080.mp4`: 34 s, one continuous real run, neither countdown nor summary. Y8 refuses trailers, so not the CrazyGames preview video: `node crazygames/video/capture.mjs <harness> --landscape --words=9` films it |

Screenshots and video were replaced on 2026-12-16 (see Review); the promos
date from 2026-11-24.

## Review

Build 001 was sent for review on 2026-11-25, 8:46 (« In review »). Y8's
answer comes in the game's Feedback tab and by e-mail; the page stays locked
until then, and « Withdraw Submission » takes it back.

- Y8's QA tab was not working yet (placeholder data, buttons that lead nowhere).

Y8's answer, 2026-12-16 (« Needs fixes »): nothing against the game, only the
media. Screenshots must show active gameplay (the home, the announcement and
the summary were returned), and the video must not include the countdown. The
promos and the run screenshot were approved.
Build 002 went back for review the same day; Y8 says up to ten days. It was
released the next day, and build 003 three days after it was sent.

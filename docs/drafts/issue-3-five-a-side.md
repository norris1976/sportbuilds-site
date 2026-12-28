# Issue #3 draft: Five-a-side Team Picker

**DRAFT – not sent.** Do not paste this into Kit until Tim has read it.

Voice is first person, plain UK English. Nothing here is a subscriber count, a testimonial, or a feature that is not in the tool.

---

## Subject line

Five-a-side teams, without the group-chat argument

### Preview text

Paste who turned up. Get two balanced sides. Copy them into WhatsApp.

### Alternatives

- Subject: Who's on bibs tonight
  Preview: A small team picker for weekly five-a-side. Free, no login.
- Subject: Issue 3: a team picker for small-sided football
  Preview: Ratings are optional. Keepers are split where it can. The list stays on your phone.

---

## The email

Hello,

This week's build is a team picker for five-a-side, and for other small-sided football where you need two, three or four sides.

I wanted it because picking teams in the WhatsApp group is the slow bit. Someone reads out the names, someone else says the teams are unfair, and then you do it again. The tool is the same job, on the phone you already have in your hand.

It is here, as a draft: https://sportbuilds.co/five-a-side/

That address is not launched yet. The page is marked so search engines should leave it alone, and it is not on the Sport Builds homepage or in the archive. I will only put it there once I am happy to share it.

### What it does

You paste or type the players who turned up, one name per line. You can give each person a rating from 1 to 5, and mark the goalkeepers. Leave a rating at 3 if you do not want to rank anyone.

You choose how many teams (2 by default, up to 4) and how many players a team can have. Two teams of five is the usual five-a-side split. If there are more people than places, the extras sit out, and outfield players sit before keepers where that is possible. If the numbers do not divide evenly, one team can have one extra player.

Pick teams, and you get each side's total and average rating, and the gap between the highest and lowest totals. Keepers are spread one per team where there are enough teams for them. Reshuffle asks for another fair split: a tie can come out differently, the totals should not get worse on purpose.

Copy for WhatsApp puts a plain-text list on the clipboard. Two teams are Bibs and Non-bibs. A third is Blue bibs, a fourth is Yellow bibs.

The last list, the ratings, the keeper marks and the team settings are saved in that browser's local storage, on that device only. Nothing is sent to me. There is a Clear saved data button, and the page says so. There is no account and no analytics. Once the page has loaded, picking teams does not need a network.

### The prompt I started from

I asked for one useful, free, no-login tool for the person who organises the weekly five-a-side, built inside this site because there was no separate repo this week. The brief, condensed:

> Build a Five-a-side Team Picker. Paste or type the players who turned up, one per line. Optionally give each a 1–5 skill rating and mark goalkeepers. Choose the number of teams (2 by default, support 2–4) and the team size. Generate balanced teams: balance the total rating, spread keepers one per team where possible, and randomise ties so reshuffle gives a different fair split. Show each team's total and average rating and the difference between teams. One-tap copy for WhatsApp, plain text, with bib colours such as Bibs and Non-bibs. Remember the last player list on the device in localStorage only, with a clear-data button, and say so in the UI. Mobile-first, accessible, works offline after the page has loaded, no external requests, no trackers. Serve it at https://sportbuilds.co/five-a-side/, with a unique title and description, a canonical URL, an OG image, WebApplication and FAQPage data, and a visible FAQ. Mark the page noindex for now and keep it out of the sitemap, llms.txt, the homepage and the archive until I approve launch. Unit-test the balancer, including a seeded random number generator, keepers, odd numbers, a known rating difference, empty and one-player cases, and HTML-escaping of names.

### What broke

Not much in the tool itself on the first pass.

The balancer tests passed the first time I ran them: the same seed gives the same teams, a new seed can reshuffle a tied list, keepers land on different teams when there are enough of them, 11 players into teams of 6 come out 6 and 5, 11 players into teams of 5 leave one sitting out, and a name like `<img src=x onerror=alert(1)>` is escaped on the page.

The scripts that draw the social image and check the site in a browser need Playwright. It was not installed in this environment, so those scripts failed until I installed it locally. I did not add it as a project dependency. The site still has no runtime packages.

A later review found real bugs, and those got fixed:

- A blank rating was treated as 1, because `Number('')` is 0. Blank, missing and invalid ratings now count as 3, and the editor, FAQ and structured data all say to leave a rating at 3.
- The GK tick box was smaller than a 44px tap target. The label around it is now at least 44 by 44 pixels.
- A team size of 0 or 99 stayed in the box even though the picker clamped it. The box now shows the clamped size, and a message says so.
- The draft page header used plain text instead of the same Sport Builds logo as the rest of the site.
- The sitting-out note sat outside the live results announcement. It is now inside that announcement.
- The page meta tag and the server header now both say `noindex, nofollow`.

### How to try it

1. Open https://sportbuilds.co/five-a-side/ (once this draft is deployed; it is not live from this file).
2. Paste the names, one per line, or press "Try an example list". The example uses invented first names.
3. Set ratings and tick GK if you want to.
4. Leave teams at 2 and team size at 5, or change them.
5. Press Pick teams. Reshuffle if you want another fair split.
6. Press Copy for WhatsApp and paste it into the group.

If you want the list gone from the phone, press Clear saved data.

Reply if you want a different default, or if bib colours are the wrong words for your game. I have not sent this.

Tim

# Branding Portfolio — Site

GSL branding portfolio. Static site built from the Zylyf template, filled with 34 extracted branding projects.

**Live:** https://kiklaneamine.github.io/gsl-portfolio/
**Repo:** https://github.com/kiklaneamine/gsl-portfolio

## Run it

Double-click `index.html`, or serve it locally (recommended, some browsers block
local scripts):

```powershell
cd "C:\Users\PC\Desktop\aaaaaa\zylyf_site"
python -m http.server 8082
```

Open http://localhost:8082

## Structure

| File | What it is |
| --- | --- |
| `index.html` | Home — hero slider + featured cards: Mama Rita, Intoku, Silent Project, Bushido Bandit; then ethos, services, team, stats, engagement models, notes, FAQ |
| `work.html` | Full archive — 34 project cards with working category filters |
| `work-<project>.html` | One case-study page per project (34 total): hero, brief, gallery, spec table, full asset archive, next project |
| `about.html` | Studio page — headline, process, stats, disciplines, client roster |
| `contact.html` | Contact + inquiry form |
| `assets/img/projects/<Project>/` | All extracted images per project |
| `assets/css/style.css`, `assets/js/main.js` | Template styles and scripts (unchanged) |

## Studio name

The studio is branded **GSL** across every page (logo, titles, footer, nav).

## Placeholders still to replace

Search and replace these strings across all `.html` files:

| Placeholder | Replace with |
| --- | --- |
| `hello@gsl.studio` | your real email (also in `mailto:` links and the footer) |
| `+965 5000 0000` | your phone (also in `tel:+96550000000` links) |
| `KUWAIT CITY, KW` / `Kuwait City (KWT)` | your city |
| `By appointment only` | your address, if you want it public |
| `1 Slot Remaining` | your current availability |

Contact values live in every page footer, so replace them globally:

```powershell
Get-ChildItem *.html | ForEach-Object {
  (Get-Content $_ -Raw) -replace 'hello@gsl\.studio', 'you@yourdomain.com' |
    Set-Content $_ -NoNewline
}
```

## Deploying

Hosted on GitHub Pages, built from `main` at the repo root. Every file is
relative-path only, so the site works equally at a domain root or under
`/gsl-portfolio/`.

To publish a change:

```powershell
git add -A
git commit -m "describe the change"
git push origin main
```

Pages rebuilds automatically in about a minute. Check status with:

```powershell
gh api repos/kiklaneamine/gsl-portfolio/pages/builds/latest
```

`404.html` is the custom not-found page. `.nojekyll` stops Pages from running
the files through Jekyll.

## Notes

- Project copy (`summary`, description, services, sector, palette, fonts) is generated
  from each project's `project.md` in `C:\Users\PC\Downloads\portfolio_output`.
- Detail-page descriptions are verbatim from the source PDF, which is set in capitals.
- Images are the native extractions from the PDF (no upscaling, no recompression).

# shreypatel1.github.io

Source for [shreypatel1.github.io](https://shreypatel1.github.io), the personal portfolio of Shrey Patel, a mechanical engineering student at Georgia Tech working on autonomous vehicles.

It is a plain Jekyll site published by GitHub Pages from the `main` branch. There is no theme and no JavaScript: one hand-written layout and one stylesheet.

## Layout

- `index.html`: the home page (projects, experience, publications, skills, education, contact)
- `_layouts/default.html`: page shell with metadata, header and footer
- `_layouts/redirect.html`: keeps the old `/projects.html`, `/experience.html` and `/research.html` URLs working by sending them to the matching section of the home page
- `_includes/`: header and footer
- `assets/css/style.css`: all styles, with light and dark mode
- `assets/img/`: images and favicon
- `assets/resume.pdf`: resume

## Preview locally

Requires Ruby.

```bash
gem install jekyll jekyll-sitemap
jekyll serve
```

Then open http://127.0.0.1:4000.

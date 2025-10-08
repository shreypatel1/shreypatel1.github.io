# shreypatel1.github.io

This repository is a simple Jekyll-based portfolio for Shrey Patel — robotics student at Georgia Tech.

What I added:

- `index.md` — Homepage with hero, selected projects, about, and contact (LinkedIn placeholder).
- `assets/css/style.css` — Minimal custom styles to complement `jekyll-theme-minimal`.
- `CNAME` and `_config.yml` were left as-is to publish at the custom domain.
 - `assets/resume.pdf` — PDF resume (linked from homepage).
 - `projects.md`, `experience.md`, `research.md` — Separate pages for detailed projects, experience, and research; accessible site-wide nav added in `_includes/nav.html`.

Local preview (requires Ruby & Jekyll):

```bash
# Install bundler + dependencies (if not already installed)
gem install bundler
bundle install

# Serve locally
bundle exec jekyll serve --livereload
```

Then open http://127.0.0.1:4000 in your browser.

Notes:
- Replace the LinkedIn URL in `index.md` with your exact profile if different.
- Replace the email placeholder with your real contact email.

# dSolve landing page design QA

Source visual: [selected full-page mockup](/home/excel/.codex/generated_images/01a2113b-9d18-79d1-96f2-4bad146ef22d/exec-38f8e4f2-6c09-4959-acb0-7247e94c4822.png)

Implementation: [desktop capture](/home/excel/.codex/visualizations/2026/11/25/01a2113b-9d18-79d1-96f2-4bad146ef22d/live-landing-desktop.jpg), [mobile capture](/home/excel/.codex/visualizations/2026/11/25/01a2113b-9d18-79d1-96f2-4bad146ef22d/live-landing-mobile.jpg)

Comparison evidence: [full page](/home/excel/.codex/visualizations/2026/11/25/01a2113b-9d18-79d1-96f2-4bad146ef22d/landing-full-comparison.jpg), [hero detail](/home/excel/.codex/visualizations/2026/11/25/01a2113b-9d18-79d1-96f2-4bad146ef22d/landing-hero-comparison.jpg)

The source is 733 × 2146 px. Desktop was captured at a 1280 × 720 CSS viewport and DPR 1, yielding a 1265 × 3040 px document capture after excluding the scroll bar. The 390 × 844 mobile viewport yielded a 375 × 2643 px capture. The desktop and source images were resized proportionally to equal widths for comparison. Both show the signed-out landing page with Working selected. Step help starts collapsed in the live page and is shown expanded in the source.

## Findings

- Typography uses Inter at 400 for display and body text and 500 for controls. The lighter heading weight and two-line hero survive the responsive layout.
- The desktop split hero, notebook crop, alternating step-help section, pale-blue practice band, FAQ, and centered closing action follow the reference. Header and content spacing are adapted to the desktop viewport, with a stacked mobile layout and no horizontal overflow at 390 px or 320 px.
- The off-white and pale-blue surfaces keep charcoal text readable. The final answer keeps the red pen treatment. The notebook is an optimized photograph and the two transparent closing illustrations sit outside the text area at desktop and mobile widths.
- The FAQ retains information about typing, photo corrections, independent checking, saved solutions, and credits. The footer links to the sample and FAQ. The design’s Pricing link was omitted because there is no corresponding public page.
- The deployed auth configuration was outside the QA state. The local server has no Clerk development keys. The public landing page returns 200, its sign-in link targets the existing Clerk route, and the protected solver fails closed until credentials are configured.

## Comparison history

- The first browser pass showed cover-image overlap because the broad Tailwind loader rule stripped the CSS module exports. The corrected rule targets the global stylesheet, and the final hero capture shows the intended product panel and image stacking.
- The first side-by-side pass showed a compressed hero and a smaller support illustration. The live version now has a taller hero, larger primary action, and more legible support illustration. The final comparisons show the revised spacing and scale.
- The Photo state initially warned about its image container positioning. After fixing the container and image loading, the clean-tab landing verification returned no browser warnings or errors.

## Verification

- Tested all three sample states, the step help disclosure, correct and incorrect practice feedback, native keyboard radio selection, the credits disclosure, and the sign-in link destination.
- Checked both closing artwork assets and their view timeline at mobile width. Motion is scoped to browsers supporting the timeline and to users without a reduced-motion preference.
- TypeScript and scoped ESLint passed.

final result: passed

## Study section update

The supplied screenshots were compared with the rendered step-help and practice sections at a 1920 × 960 CSS viewport, DPR 1. The 1905 × 3140 px capture was cropped to each section and normalized to the same comparison width as the supplied 1920 × 1080 px screenshots.

- [Step help comparison](/home/excel/.codex/visualizations/2026/11/25/01a2113b-9d18-79d1-96f2-4bad146ef22d/expanded-step-help-comparison.jpg)
- [Practice comparison](/home/excel/.codex/visualizations/2026/11/25/01a2113b-9d18-79d1-96f2-4bad146ef22d/expanded-practice-comparison.jpg)
- [Mobile capture](/home/excel/.codex/visualizations/2026/11/25/01a2113b-9d18-79d1-96f2-4bad146ef22d/expanded-study-mobile.jpg)

The notebook art, regular Inter headings, off-white background, and pale blue practice surface keep the same visual treatment. Both desktop sections use less vertical padding. The two-column practice layout makes room for the settings and a concise explanation of the real practice and Try it first features. On mobile, content stacks with no horizontal overflow.

The browser checks covered the simpler and deeper explanations, the example custom doubt, changing difficulty, correct and incorrect feedback, the final score, and starting a fresh set. The landing examples use preset content. The solver handles custom follow-ups and generated sets. The browser reported no errors or warnings, and TypeScript and scoped lint passed.

final result: passed

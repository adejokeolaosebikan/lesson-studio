# Twenty ways to animate a lesson

The [first corpus](motion-corpus.md) tested a branch diagram, a rewrite and a pointer. The author can now inspect or change 20 styles in Review → Edit video → Tweaks. Automatic and Original slide are controls outside that count. Each style is a function of the content and the current narration beat. The writer supplies structured text and a proposed style. It cannot execute code through a slide. The same React and SVG shapes are used in the editor and in the browser that supplies frames to FFmpeg.

## What to try

Each row describes one complete example in [motion_lab.py](../../worker/motion_lab.py). The last column introduces cases outside the script for checking layout and seek behavior.

| Lesson | What the viewer follows | Second set |
| --- | --- | --- |
| Harvest | Bar comparison → worked solution → parts of a whole → trend line | Signed temperatures, π and superscripts, a fractional split, tied values and CJK labels |
| Stockroom | Running balance → question reveal → progress meters → decision paths | Negative intermediate balance, Spanish prompt, five meters including both extremes, three package sizes |
| Printmaking | Layer build → process flow → repeating cycle → side by side | Five strata, five untitled steps, two-stage editing loop, lighting comparison |
| Release note | Conversation → before and after → milestones → code trace | Arabic turns and mixed-direction room number, uneven years, quoted SQL and a Greek letter |
| Garden shift | Branch diagram → guided pointer before and after sorting → guided reading → checklist | Two input devices, repositioned local UI capture, identical passages, check marks |

Use 2–3 plain cards, or a numbered list for up to five labeled observations. For process and checklist the body alone is enough. For charts, use a different title for each sample and a single number with the same unit in every body. Keep dates in the title. Order all cards as spoken and say their titles when natural. A trend assumes equally spaced samples. Milestones preserve order without implying elapsed time. A running balance starts at zero. A share needs positive percentages totaling 100. Independent meters can include zero. Check that the values actually describe one whole before using a share.

Automatic recognizes ordered years, Question and Answer, steps, comparable quantities, revisions and marked screenshots. Remaining plain cards can use a branch diagram. The writer or author chooses more specific relationships, such as a loop or a decision. Check the result when a writer has guessed, omitted material or mistaken an identifier for a measurement. An incompatible explicit style keeps the original layout. If the content is too large for the animated frame, inspect the export receipt and shorten it. Review the exact text of code, quantities, highlights, targets and narration before sharing.

## Research and decisions

Five list searches informed five source reviews. Two paper searches and two dataset searches explored staging and input quality. The implementation keeps one clock and adds no animation dependency.

| Starting point | Implementation evidence | Decision |
| --- | --- | --- |
| [Awesome charting](https://github.com/zingchart/awesome-charting) | [D3 numeric interpolation](https://github.com/d3/d3-interpolate/blob/6562b85040f7a9b96efe49b54a77eb6fceafa1c1/src/number.js) | Interpolate geometry on a fixed full-series scale. Keep the actual labels unchanged. |
| [Awesome diagram tools](https://github.com/dakotac1994/Awesome-diagram-tool) | [D2 frame generation](https://github.com/d2lang/d2/blob/38d76f5903d0bd6a72fa5a87a6d88d6187ef1166/internal/d2cli/video_frames.go) | Keep node positions stable while revealing edges. Use fixed layouts for small diagrams. |
| [Awesome web animation](https://github.com/sergey-pimenov/awesome-web-animation) | [Anime.js seek](https://animejs.com/documentation/timeline/timeline-methods/seek/) | Make a direct seek sufficient to reconstruct a frame. Test revisiting a partial pose after both extremes. |
| [Awesome documentation](https://github.com/officialrajdeepsingh/awesome-documentation) | [Code Hike annotations](https://codehike.org/docs/concepts/annotations) and [Shiki token identity](https://github.com/shikijs/shiki/blob/7f4ab3cbb3e97bea14967efe1a3472b5ba31459b/packages/magic-move/src/core.ts) | Anchor text focus to a specific row, even with repeated words. Reveal each command inside its measured span. |
| [Algorithms education](https://github.com/gaerae/awesome-algorithms-education) | [Algorithm Visualizer player](https://github.com/algorithm-visualizer/algorithm-visualizer/blob/18de2edf6b629e843ee4bcedfa2208d22b253f0f/src/components/Player/index.js) | Separate worked steps and reveal the answer on its own cue. The video remains linear. |

[Gemini²](https://arxiv.org/abs/2108.04385) motivated checking intermediate transitions as well as final frames. [OHRBench](https://arxiv.org/abs/2412.02592) informed the separation of formatting noise from meaning-changing errors. [ToTTo](https://huggingface.co/datasets/google-research-datasets/totto), [ChartX](https://huggingface.co/datasets/InternScience/ChartX) and [HowTo100M](https://huggingface.co/datasets/HuggingFaceM4/howto100m) inspired synthetic cases for selected cells, chart types and rough instructional speech. No dataset records or third-party videos are bundled. These are local fixtures, not scores on those benchmarks.

Jev reviewed the research summaries, 12 ambiguous teaching examples and 42 decoded frame crops. Its choice sometimes proposed a partition for incomplete percentages and even for a bare title. Numeric validation therefore runs locally. A deliberately clipped control got only 0.53 for clipping. Treat these judgments as leads for inspection. Geometry, timing, caption and author checks remain necessary. The app makes no Jev calls.

## Reproduction

Use the local setup in the [README](../../README.md). Start a production web build with a temporary data directory. Use the same APP_URL and RENDER_TOKEN in the worker shell with its Python environment active, Chrome and FFmpeg available. Use fresh output directories.

```sh
(cd web && npx vitest run lib/story.test.ts lib/motion.test.ts lib/ai/repair.test.ts)
cd worker
python motion_lab.py /tmp/lesson-examples --showcase
python motion_lab.py /tmp/lesson-primary --probe forward
python motion_lab.py /tmp/lesson-alternates --probe reverse
```

- The two probes each exercise 21 scenes at opposite placement limits. Each seeks to a partial pose, the end, the start and the same partial pose. The check requires distinct poses, no measured label overflow and at most one intensity level of replay drift per channel. Inspect the saved images for misleading connections and overlapping labels too.
- The showcase uses Kokoro Heart and checks the requested kind, one entrance per item, ordered cues within narration and visible pixel changes away from captions after encoding. A moving camera can also change pixels. Compare the browser poses and inspect the output before judging the motion.
- The first complete evaluation after refinement produced five 1080p30 lessons with 55 cues across 21 animated scenes and five covers. All five decoded, their SRT words matched the chapter receipts and each audio/video duration difference was under one frame. Manual review caught badge occlusion, a ring seam, squeezed answer text and cursor travel beyond the command in earlier versions.
- The web tests exercise every new style through normalization and cut saving, malformed quantities, missing labels, copied instructions, custom styling, incompatible requests and confirmed screenshots. A separate local Qwen3 0.6B writing trial used farm counts, disfluent print instructions, a damaged ticket and a two-route travel policy. Shortening the prompt reduced copying of layout names. That writer still returned extra slides and invented details. The showcase uses authored scripts to measure rendering independently of writer accuracy.

The tests compare the original three and new seventeen on shared contracts. They do not establish audience preference, learning gains, support for arbitrary scripts or accuracy of a provider's interpretation.

# Narration-driven motion for generated lessons

Start with a diagram that connects a claim to its evidence. Keep the original passage in view as a line grows out of it, then reveal the matching conclusion. Someone watching on mute should still be able to answer “where did that come from?” The same timing system can drive a walkthrough or a correction to a sentence.

This is a design proposal based on three standalone experiments. It introduces no runtime changes or dependencies.

## Where it fits

At `9939b50`, [states.py](../../worker/render/states.py) describes successive pictures. [reveal_times](../../worker/render/timeline.py) scans forward for matching words, spacing reveals across the slide if a match is missing. That works for a general card. It can confidently highlight the wrong claim if the same name appears twice.

Use the existing [render pipeline](../../worker/render/pipeline.py). Plan before recording, resolve cues after tempo and duration adjustments, then draw the frames before the existing audio mix. [Kokoro](../../worker/render/voice.py) already supplies word timings. The [Qwen path](../../worker/render/qwen.py) supports alignment and can fall back to estimates. Mark the timing source on each section. Estimated timing is suitable for broad entrances. Require a verified match or author confirmation for pointing at a particular word.

## Three scene types

| When to choose it | What the renderer does | Reject the scene if |
| --- | --- | --- |
| Evidence map | Lay out a passage and two to five conclusions. Highlight one quote, draw its connector, reveal its card, then hold the completed map. | A conclusion lacks a source, connectors cross labels or text overflows. |
| Guided demonstration | Capture approved interface states. Place the pointer and camera from measured control bounds. Wait for the result before opening its source. | A target is missing, ambiguous, hidden or outside the final crop. |
| Sentence repair | Hold the weak sentence in place. Highlight two source spans, move the owner into the sentence and replace a vague date with the exact one. | An inserted fact cannot be traced to the source or a line breaks during movement. |

The map needs only structured text and source links. It is the smallest useful first release. Reuse its span handling for sentence repair. A walkthrough also needs a maintained, isolated example workspace. Show when the interface is illustrative.

## How the tools fit together

Five searches of curated lists led to five repository investigations. Two paper reviews and two model searches covered timing, authoring and locating screen elements. List membership was a discovery aid. The following choices depend on what the underlying tools actually expose.

- **Layout.** [Awesome DataViz](https://github.com/hal9ai/awesome-dataviz/blob/bb6bea6ed98d1bf60aff3f5380c231e0a83befa0/README.md#L108) led to [ELK.js](https://github.com/kieler/elkjs). Measure text first, compute node positions once, then draw a partial curve at each frame. Fix output order to the narration. A layout engine cannot decide which quote supports a claim.
- **Motion.** [Awesome JavaScript](https://github.com/sorrycc/awesome-javascript/blob/e80a7a402309766d2f2346e50fae431174e570fa/README.md#L1035) led to [Anime.js](https://animejs.com/documentation/timeline/timeline-methods/seek/). Seek a paused timeline to the requested millisecond with callbacks muted. Compute visible state from time so scrubbing backward and parallel rendering work.
- **Capture.** [Awesome Playwright](https://github.com/mxschmitt/awesome-playwright/blob/1307ee9969f67cce6fe5c621f12514a56c8c3bb7/README.md#L99) led to [Cutaway’s action runner](https://github.com/half144/cutaway/blob/89b3f855d8793695e914fa734834ea0d5b25b21d/src/capture/actions.mjs#L116-L142). Use [Playwright locators](https://playwright.dev/python/docs/api/class-locator#locator-bounding-box) on local fixtures. Record bounds alongside screenshots after fonts settle. Apply the same camera transform to the pointer and pixels.
- **Preview.** [Awesome Video as Code](https://github.com/voidforall/awesome-video-as-code/blob/c6ca8ba46caa2708a43b5658b0fd5db67946ebf1/README.md#L66-L68) points to [Remotion Player](https://www.remotion.dev/docs/player/player) for React preview and [Motion Canvas](https://motioncanvas.io/docs/time-events/) for named time events. Evaluate a player if interactive editing warrants a second rendering environment. Check the selected version’s license before adoption.
- **Speech and targeting.** [Awesome Video](https://github.com/krzemienski/awesome-video/blob/be0c146ae2dbab74e21ba6bc65706545d5fb02b5/README.md#L858) led to [WhisperX](https://arxiv.org/abs/2303.00747), an alignment candidate for recorded speech. First test the current [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) and [Qwen aligner](https://huggingface.co/Qwen/Qwen3-ForcedAligner-0.6B) paths. For screenshot-only material, [PaddleOCR detection](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det) supplies regions that still need recognition. [ScreenSpot-Pro](https://arxiv.org/abs/2504.07981) illustrates the difficulty of locating controls in dense interfaces. Require review before using an inferred target.

[WonderFlow](https://arxiv.org/abs/2308.04040) connects narration spans to visual elements and animation presets. [Gemini](https://arxiv.org/abs/2009.01429) describes transitions that run together or in sequence. Both concern data visualization. Here the transferable idea is to pair each phrase with a visible change. Test the pairing explicitly, as suggested by work on [instructional video correspondence](https://arxiv.org/abs/2301.02307). More intermediate poses alone do not guarantee a better explanation, a useful caution from [Gemini²](https://arxiv.org/abs/2108.04385).

## What the experiments established

A local Qwen3 0.6B planner selected the intended template for two of three scripts. It proposed a walkthrough for a sentence edit with no interface. A check against hand-declared available inputs selected the only compatible template and stopped on missing or ambiguous alternatives. This small trial exposed a failure mode. It does not measure general accuracy.

The prototypes used authored scenes, Kokoro Heart, Canvas and FFmpeg. ELK.js placed the diagram, Playwright captured a fictional interface and Anime.js moved the text. No generative video model was involved. The three exports contained 660, 627 and 551 frames at 1080p30. Across 75 sampled positions, raw frame hashes matched when seeking forward, seeking backward and rendering in sequence on one host. Decoded captions matched the scripts. These checks establish repeatability on the examples. Production throughput, cross-platform rendering and learner comprehension remain open.

## First integration test

1. Have the planner select an allowed scene, asset IDs, quote ranges and narration spans with an occurrence index. Accept only validated data. Keep executable code, paths and network destinations under application control.
2. Store the plan with the source revision. Preserve the original when creating an [editable cut](../../web/lib/cut.ts). Recompute anchors after a rewrite or voice change. Flag lost references and offer the existing static slide.
3. Render a passage with repeated names, a pause, a long translation and a changed speaking rate. Check the actual export with captions on and off. Confirm the correct occurrence, readable text, a stable final hold and identical preview and export positions.
4. Compare with the current slide and an authored reference at normal playback speed. Ask viewers which line supports the answer, who owns the task and when it is due. Record wrong answers, replay requests, render time and memory before expanding the template set.

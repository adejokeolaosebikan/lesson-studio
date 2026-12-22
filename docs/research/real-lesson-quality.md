# Reviewing real lessons from source to playback

December 19, 2026. The comparison starts at `e9e1dda`. The previous [motion suite](motion-library.md) checked the animation primitives. This exercise checks the writer's choice of what to teach, how to show it and what to say aloud.

## Inputs and method

The corpus contains 56 distinct public excerpts of 1,095 to 4,500 characters. Eight examples guided early development, 16 were used for validation and 32 were initially held back. Later revisions used results from the whole set. Treat the final comparison as a repeatability exercise on known inputs.

| Material | Count | What made the excerpts difficult |
| --- | ---: | --- |
| [Plotly CSV files](https://github.com/plotly/datasets) | 9 | Truncated rows, ambiguous headers, dates and long figures |
| [Software Carpentry shell lessons](https://github.com/swcarpentry/shell-novice) | 7 | Code blocks, prompts, example paths and prerequisites |
| [Project Gutenberg](https://www.gutenberg.org/) | 8 | Older vocabulary, dialogue, paragraphs starting mid-thought |
| [Stack Exchange answers](https://api.stackexchange.com/docs/answers) | 7 | Raw HTML, missing questions and specialized terms |
| [3Blue1Brown subtitles](https://github.com/3b1b/captions) | 8 | Timecodes, partial sentences and references to absent drawings |
| [Python](https://github.com/python/cpython/tree/main/Doc/whatsnew) and [NumPy](https://github.com/numpy/numpy/tree/main/doc/source/release) release notes | 5 | Contributor comments, markup, partial feature lists |
| [MDN Web Docs](https://github.com/mdn/content) | 5 | Front matter, macros, JavaScript examples and output |
| [Python tutorials](https://github.com/python/cpython/tree/main/Doc/tutorial) | 7 | reStructuredText, interactive input, nested conditions and tracebacks |

1. Screen public text as untrusted data. Freeze the excerpt, URL, SHA-256 and split. Use the same brief for every item.

   > Teach a beginner one useful, concrete lesson from this material. Stay within what it supports.

2. Pass the text through `referenceFromPaste` and `combineReferences`. Take the first idea returned by `proposeIdeas` and keep it fixed across passes. Use the configured DeepSeek V4.1 Flash writer through OpenRouter. Use `writePlan` with its normal repair and fit logic followed by `reviewPlan`. No manual changes to scripts, examples or card text.
3. Render with `render.pipeline.make_video`, a production Next server and temporary storage. Request 36 seconds, normal pace, Kokoro Heart, captions and music. This batch invokes the application functions directly. It skips interactive approvals, account setup and the queue. Compare actual chapter times and the decoded media. A model retry after invalid JSON retains the original proposal.
4. Decode a frame at 31%, 67% and 95% of each chapter's speech. Evaluate those frames together with the source, timed SRT and entrance times using Jev 1.16. Review the last sample of each teaching slide separately at 1024 × 576 with the corresponding narration. Score below 0.8 means investigate. The model sees sampled images and text. It cannot hear the voice, inspect intervening frames or establish comprehension.
5. Check full decoding, stream durations, audible signal, caption order and normalized caption text against the timed words. Inspect sampled frames and listen to finished audio, including a comparison holding the generated script constant. These checks complement [caption review](https://www.w3.org/WAI/media/av/captions/) and [speech output assessment](https://www.itu.int/rec/T-REC-P.85/en). They do not constitute a listener study.

## What changed during evaluation

- **Evidence.** A release summary that named a proposal led to unsupported claims about prior syntax errors. A shell lesson confused an example home folder with the current directory. Check each factual assertion against the supplied material, including the final answer. This follows the motivation of [FActScore](https://aclanthology.org/2023.emnlp-main.741/). A lower warning count still requires author review. A first draft with flagged claims can cost one extra writing request and a fresh verification. Keep the original if the replacement fails its checks.
- **Visuals.** Reading both state populations took 47.7 seconds in a 36-second lesson. The first comparison layout took 36.0 seconds. An intermediate pass chose 55 quiz reveals in 112 teaching scenes. That prompted a second full run emphasizing actual outcomes, worked comparisons and decision branches. Timing follows the spoken answer, ordered labels or a matching number of measured sentences when possible. Ambiguous cues can still use even spacing.
- **Speech.** The installed [Kokoro ONNX 0.6.1](https://pypi.org/project/kokoro-onnx/0.6.1/) [tokenizer](https://github.com/thewh1teagle/kokoro-onnx/blob/main/src/kokoro_onnx/tokenizer.py) can expand one number into several words. Keep neighboring prose together for contextual stress, isolate expansions and retain the original caption tokens. The [pause helper](https://github.com/thewh1teagle/kokoro-onnx/blob/main/src/kokoro_onnx/pauses.py) extends detected quiet intervals and shifts phoneme times. Targets changed from 250 to 340 ms for sentences and 100 to 130 ms for clauses, with a 600 ms question target. A fixed-script measurement on the raw state-comparison recording found a 570 to 600 ms change after the question using 10 ms frames at 40 dB below peak frame RMS. These are silence targets, not guarantees. The worker still honors the selected pace. Inflection comes from phrasing, punctuation and contextual pronunciation. There is no new pitch model.
- **Application path.** A separate 90-second request used a temporary local account, a pasted [standard library tutorial](https://github.com/python/cpython/blob/main/Doc/tutorial/stdlib.rst), the first suggested idea and the normal outline, slide, video and Review screens. The SQLite worker produced five scenes in 83.6 seconds of playback. Checked the outline and player at 1440 and 390 pixels and sought through the browser video. This run used the draft before the last animation refinements.

## Reading the results

Eight negative controls paired narration with a different lesson's teaching frame. Jev assigned match scores of 0.01–0.02. This distinguishes unrelated frames. The finer question of whether one valid treatment teaches better than another is less certain. In particular, a legible final frame can still reveal a key fact too late. Check weak scores and the original evidence before approving any video.

### Changes prompted by the second run

- Rechecked 15 original drafts with a grounding score below 0.70 or a teaching frame scoring below 0.80 for match or clarity. The verifier could miss the fact that a correct figure appeared under the wrong heading for the example being discussed. It now sees the layout and checks narrated examples against visible labels and values. The median grounding score moved from 0.67 to 0.76 in this subset. Clear frames increased from 26 to 28 of 30. Matches stayed at 23 of 30. Resampling the writer and verifier adds uncertainty.
- In one shell lesson the narrator first said “a prompt” and only later “the prompt”. The exact label left the comparison empty for 9.14 seconds. At 11.7 seconds into the movie the first card was absent. The new render shows it at that point, while the second still enters at 19.297 seconds. Re-rendered six comparisons from the same generated scripts. Keep the original anchor when a question precedes it.
- One agricultural lesson still explained a poultry cell over a chart of total exports. This prompted a fresh writing and rendering pass on all nine data tables. The writer is asked to keep a single measure, show the column and row being discussed, and avoid extrapolating from a single class. The gallery uses each latest output regardless of score.

- A wind table stopped mid-row at WSW. An early draft used invented totals of 8.7 and 8.5 for WNW and NW. Summing the supplied rows gives 8.6 and 8.4. A simple repeated-label table ending in a partial record now triggers a narrower comparison. The final draft compares W at 2.3 with WNW at 2.6 in one band and WSW at 2.2 with W at 1.8 in another. Checked all four against the original records. This heuristic skips quoted fields and cannot detect every truncation.

### Measurements

Medians are model scores on a 0–1 scale. The last two columns count teaching frames at or above 0.80 in the separate frame review. The baseline has eight examples and 16 teaching frames. Each full pass has 56 examples and 112 teaching frames. The last set combines the second pass with the targeted iterations above.

| Run | Source support | Concrete lesson | Spoken wording | Visual fit across frames | Readability | Closing check | Matched | Useful |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline, eight | .745 | .895 | .945 | .625 | .805 | .875 | 15 | 12 |
| First full pass | .860 | .945 | .960 | .600 | .850 | .895 | 104 | 67 |
| Second full pass | .845 | .940 | .955 | .605 | .840 | .850 | 105 | 77 |
| Final, same eight as baseline | .855 | .930 | .960 | .515 | .855 | .830 | 16 | 13 |
| Final, all 56 | .855 | .940 | .960 | .620 | .850 | .880 | 103 | 80 |

Across the 56 final exports, 111 of 112 teaching frames met the clarity threshold. Only two whole lessons met the 0.80 threshold for visual fit across frames. A separate three-frame check per scene with word onsets flagged 37 possible early reveals, five late reveals, five static scenes and five example mismatches. The median fit on that check was 0.67. These flags warrant inspection. An early flag can be misleading when the question and answer are both spoken before the first sampled frame.

Compared the eight pairs again with the order reversed, using the rendered teaching frames and scripts. For spoken wording Jev preferred the new version in both orders for five pairs and the original for three. For visuals the counts were four and three with one split. For the example itself they were one and four with three splits. There is no consistent win on every criterion. The author should review the evidence and pacing before publishing. The final plans retained 31 slide or source warnings counted by affected lesson. Some question a valid deduction. Others catch real overstatements.

All 56 latest files decoded as 1080p H.264 with AAC audio at 30 video frames per second. Maximum stream duration difference was 23 ms. Timed words stayed within their chapters and captions matched after normalization. All 38 timed quiz answers started within a millisecond of the response timestamp. The median speaking rate was 155.5 words per minute excluding gaps between scenes. Durations ranged from 31 to 45 seconds with 44 within 10% of the requested 36. Technical checks passed even on lessons that still need editorial work. Technical abbreviations and numeric ranges can still sound mechanical, including “one dash two” in the wind example.

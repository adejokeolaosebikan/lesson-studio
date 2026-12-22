# Publication checks for generated lessons

## Research basis

- FActScore decomposes generated text into atomic facts and checks them against a knowledge source. Its reported human evaluation concerns biographies. ALCE evaluates citation quality alongside correctness and fluency. Together they motivate checking the evidence for each teaching claim, including facts expressed only in visual labels or quiz explanations. [FActScore](https://aclanthology.org/2023.emnlp-main.741/) · [ALCE](https://aclanthology.org/2023.emnlp-main.398/)
- In experiments teaching how a bicycle pump and car brakes work, Mayer and Anderson found better problem-solving transfer when corresponding narration and animation were concurrent. That result supports checking whether the relevant visual is visible as the phrase is spoken. A universal tolerance in milliseconds remains unestablished. [Mayer and Anderson, original paper](https://mrbartonmaths.com/resourcesnew/8.%20Research/Explicit%20Instruction/Instructive%20Animation.pdf)
- W3C guidance treats captions as synchronized equivalents for speech and meaningful non-speech audio and advises keeping relevant visuals unobscured. ITU-T P.85 measures perceived synthetic-speech quality through listener judgments after comprehension questions. [WCAG prerecorded captions](https://www.w3.org/WAI/WCAG22/Understanding/captions-prerecorded) · [ITU-T P.85](https://www.itu.int/rec/T-REC-P.85/en)

## Proposed checks for Lesson Studio

1. **Evidence coverage.** Record each material claim, its narration or visual location, and an exact source passage or image region. Check completeness and support independently. Hold publication when a material claim is missing evidence, contradicts the cited material, or exceeds what the source supports. Review calculations and interpretations against their inputs.
2. **Rendered timing.** Keep local Kokoro and the deterministic renderer. Derive teaching cue times from finalized speech timing after pause and pace adjustments. Record the intended visual, phrase, and timing provenance. Check the encoded output around each key entrance and through the spoken phrase. Flag estimated or unresolved word anchors for playback review. Check caption text and timing against final audio, and inspect overlap with teaching visuals.
3. **Narration.** Listen to the final mix at normal speed and flag errors with timecodes. Check pronunciation of terms, units and ranges, phrasing and stress, pause placement, intelligibility, clipping, and music masking. For a change to narration, compare matched-script recordings with hidden variant names and collect listener ratings and a comprehension response. Treat pronunciation and missed content as actionable findings independently of preference.
4. **Publication decision.** Record findings per lesson with evidence, timecodes and reviewer disposition. Hold material factual, timing, caption, or intelligibility defects for correction. Use sampled frames and model scores to prioritize playback. Learner comprehension requires separate human evidence, such as a transfer question.

## What we measured

The development set contains the 31 previously flagged lessons. Starting with their original inputs and machine-generated proposals, the first revision left warnings on 15. Further reviews, regenerated plans and matched-script exports left four warnings. The initial screen held seven lessons including three additional scene reviews. A subsequent quiz check found further problems. These are development results with repeated attempts. They cannot estimate first-attempt reliability.

Each new input used one brief, “Teach a beginner one useful, concrete lesson from this material. Stay within what it supports.” The harness passed the actual excerpt through paste normalization, the first generated proposal, scriptwriting, source review, local speech, rendering, captioning and MP4 export. It used DeepSeek V4.1 Flash through OpenRouter, Kokoro Heart at normal speed, music and captions, and a 36-second target. It invoked the production functions directly, bypassing the UI, approval and job queue. No scripts were written by hand. All inputs were public excerpts, screened before writing. URLs and excerpt hashes were distinct. Different batches can share publishers and topics.

The screen required a successful decode, expected streams, caption and timing checks, a clean Jev editorial classification, no outstanding source or layout warning, and both match and clarity of at least 0.80 on both teaching and closing frames. A separate review compared temporal flags with frames around actual entrances and measured word times. We held confirmed problems and included additional listening findings. A comparison can display both inputs before the question. Showing the solution early is a different case. These thresholds are operational choices. Jev judged text and sampled frames. It did not hear the audio. We retained the overall film ratings separately as diagnostics. In particular, the broad visual fit rating was frequently low even for videos passing both individual scene checks. A screen pass does not mean all judges agreed.

A later review found quizzes that asked for facts in the reference but missing from the lesson. We added a separate Jev check on the final recall question, showing the lesson up to the question and identifying the hidden solution for comparison. We held every item it marked missing or inconsistent, then applied the same rule retrospectively across all batches below. The last batch used eleven previously unseen excerpts from tables, fiction, Git and Django after the writer and verifier changes. Only that batch was unseen when we chose this additional rule.

| Batch | Inputs | With warnings | Passed screen |
| --- | ---: | ---: | ---: |
| Development after iteration | 31 | 4 | 21 |
| First new batch | 20 | 4 | 10 |
| Second new batch | 18 | 7 | 7 |
| Third new batch | 18 | 8 | 7 |
| Writer revision | 18 | 9 | 7 |
| After timing and spacing changes | 15 | 6 | 4 |
| After proposal changes | 15 | 7 | 5 |
| After quiz changes | 11 | 2 | 5 |

Across the 115 new inputs, 45 passed the screen. That pools different versions of the pipeline. On the last 11 alone, 5 passed. Of 101 final recall questions across development and new batches, 16 were flagged for insufficient evidence. The additional screen caught three previously passing development cases, including an author whose name first appeared in the answer.

A robustness check illustrates how sensitive the result is to the choice of judge. Among the 66 passes, 64 scored below 0.80 for visual fit on the nine-frame contact sheet. None met 0.80 on every contact-sheet dimension. Those images reduce a full slide to 512 × 288. We used individual scene frames for the main screen and kept both assessments. Neither establishes publishability.

The new batches keep the first completed result per input, including internal repair attempts. Rewrites of already seen material were kept separate. The proposal batch used fresh excerpts from tables, fiction, Git manuals, Django documentation and Python release notes. A regression test during that run caught grouping separators being counted as additional numbers. The final validator counts 9,000 once. We checked the stored plans again with the corrected rule.

146 of 146 primary MP4s passed full decode, H.264/AAC 1080p30, stream duration, caption text and order, measured speech, signal and entrance ordering checks. The largest audio/video duration difference was 23.0 ms. In 101 measured question/answer transitions, the scheduled reveal differed from the first response word by at most 0.5 ms before frame quantization. This does not prove that the first response word contained the answer or that every visual cue landed correctly.

## Follow-up checks

We ran the revised verifier on four saved quizzes with missing information. It flagged all four, including the missing author, two table lookups and a question about tooth spacing that the preceding slides never explained. One provider response was empty before retry. This was a targeted regression check. The saved scores still reflect the original videos.

We also generated new proposals and videos for the seven development cases held by the initial screen, plus one numeric narration example. Three of those seven passed the stricter checks on the new attempt. The numeric lesson improved in playback but its teaching frame still fell below the match threshold. These extra attempts are excluded from the counts above.

The median speech rate was 153.5 words per minute using chapter speech spans. In 51 chapters the renderer used even spacing when a reliable phrase anchor was unavailable. Two of the last three table inputs triggered revision for spoken lists of numbers. Playback and inspection caught a repetitive literature explanation and a lesson referring to a table while showing only selected values. Both remain on hold.

## Matched examples and remaining limits

- The lecture's activation card started at 12.397 seconds instead of 11.328, just before the next sentence at 12.649. The Alice quotation's final highlight moved from 16.091 to 12.458 seconds. The comparison in a fiction lesson moved from 14.758 to 10.673 seconds as the speaker introduced the refusal.
- The same table script spoke “one to two” for the 1-2 band and retained 1-2 in captions. A CSV lesson retained three spaces in the row the viewer had to inspect. Listening to selected final mixes still exposed mechanical runs of labels and numbers.
- Some proposals infer a field's meaning, lose a qualification or set a question the viewer cannot answer from the frame. Short citations and structured markup also produce false alarms. A clean source verdict cannot certify visual clarity or natural delivery. Keep author review. No listener panel, long lesson, real screenshot workflow or learner transfer study was included.

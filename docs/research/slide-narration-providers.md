# Local narration and timing

The worker uses one [Kokoro ONNX graph and voice bundle](../../worker/render/model.py). Install with `python -m render.model` before starting the worker. Both the scene audition and MP4 render call the same [recording pipeline](../../worker/render/pipeline.py). A generation error stops the job. An uploaded recording supplies the original audio for its slide.

The [narrator](../../worker/render/onnx_voice.py) matches phoneme durations to written words, including numbers and measurement ranges. The worker uses decoded sample counts to join beats, accounts for speed edits and schedules card entrances just before the corresponding speech. The exported MP4, chapter metadata and captions share that timing. Recording timestamps are estimates when local alignment is unavailable.

Run `python -m pytest -q tests/test_voice.py tests/test_kokoro_voice.py tests/test_beats.py tests/test_music.py tests/test_video_parallel.py` in the worker environment after installing the bundle. The offline tests block network connections while generating speech. Repeat an export with the [music flags](../../deploy/FIREBASE.md#local-narration-and-optional-music) off, with a track added, then with it removed. Check the outro and compare captions. The source MP4 always keeps its original mix.

"""Run once per render in the qwen-asr environment, with local audio paths on stdin."""
import json
import sys
from pathlib import Path


def align_words(spans, text):
    # Preserve punctuation when the aligner splits an abbreviation or drops a dash.
    def letters(token):
        return sum(char.isalnum() for char in token)

    words = text.split()
    if sum(map(letters, words)) != sum(letters(mark.text) for mark in spans):
        raise ValueError("Alignment does not match the script")
    result = []
    index = consumed = 0
    for word in words:
        count = letters(word)
        if not count:
            continue
        start = spans[index].start_time
        while count:
            mark = spans[index]
            length = letters(mark.text)
            take = min(length - consumed, count)
            consumed += take
            count -= take
            if consumed == length:
                index += 1
                consumed = 0
        result.append({"t": start, "d": max(0, mark.end_time - start), "w": word})
    if not result:
        raise ValueError("No aligned words")
    # Aligner timestamps are quantized. Give short articles a selectable
    # interval even when they share a tick with the next word.
    stop = spans[-1].end_time
    if stop <= 0:
        raise ValueError("No speech detected")
    minimum = min(.04, stop / len(result))
    for i in reversed(range(len(result))):
        word = result[i]
        # Reserve enough space for preceding words even if the first
        # alignment starts at zero and several entries share that tick.
        end = min(stop, max((i + 1) * minimum, word["t"] + word["d"]))
        start = max(i * minimum, min(word["t"], end - minimum))
        word.update(t=start, d=end - start)
        stop = start
    return result


if __name__ == "__main__":
    import torch
    from qwen_asr import Qwen3ForcedAligner

    torch.set_num_threads(4)
    model = Qwen3ForcedAligner.from_pretrained(sys.argv[1], device_map="cpu", dtype=torch.float32, local_files_only=True)
    result = []
    for path, text in json.load(sys.stdin):
        spans = model.align(audio=path, text=text, language="English")[0].items
        result.append(align_words(spans, text))
    Path(sys.argv[2]).write_text(json.dumps(result))

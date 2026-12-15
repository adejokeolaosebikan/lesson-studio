"""Azure Speech narration with word boundaries for the existing caption timeline."""
import os
from pathlib import Path
from xml.sax.saxutils import escape, quoteattr


def speech_markup(text: str, voice: str, rate: str) -> str:
    return (
        '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US">'
        f'<voice name={quoteattr(voice)}><prosody rate={quoteattr(rate)}>{escape(text)}</prosody></voice></speak>'
    )


def record(text: str, voice: str, rate: str, path: str) -> list[dict]:
    import azure.cognitiveservices.speech as speech

    config = speech.SpeechConfig(subscription=os.environ["AZURE_SPEECH_KEY"], region=os.environ["AZURE_SPEECH_REGION"])
    config.set_speech_synthesis_output_format(speech.SpeechSynthesisOutputFormat.Audio24Khz48KBitRateMonoMp3)
    synth = speech.SpeechSynthesizer(speech_config=config, audio_config=None)
    words = []

    def boundary(event):
        if event.boundary_type == speech.SpeechSynthesisBoundaryType.Word:
            words.append({"t": event.audio_offset / 1e7, "d": event.duration.total_seconds(), "w": event.text})

    synth.synthesis_word_boundary.connect(boundary)
    result = synth.speak_ssml_async(speech_markup(text, voice, rate)).get()
    if result.reason != speech.ResultReason.SynthesizingAudioCompleted or not words:
        raise RuntimeError("Azure Speech did not return a timed recording")
    Path(path).write_bytes(result.audio_data)
    return words

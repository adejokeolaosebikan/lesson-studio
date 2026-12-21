# Slide narration providers

Checked December 21, 2026. The product choice specifies Google and Kokoro without a Google voice ID. The default is [Google Neural2](https://docs.cloud.google.com/text-to-speech/docs/list-voices-and-types) in US English. The alternate choice, Kokoro Premium, uses the existing [Kokoro Heart engine](../../worker/render/kokoro_voice.py). Premium is a picker label. The [Kokoro model](https://huggingface.co/hexgrad/Kokoro-82M) runs on the worker.

## Worker contract

Enable the Cloud Text-to-Speech API and [billing](https://cloud.google.com/text-to-speech/pricing). Use [Application Default Credentials](https://docs.cloud.google.com/text-to-speech/docs/authentication) on both the render worker and the audition service. The [adapter](../../worker/render/google_voice.py) uses an OAuth bearer token with the cloud-platform scope. It sends the following shape to the [v1beta1 synthesis endpoint](https://docs.cloud.google.com/text-to-speech/docs/reference/rest/v1beta1/text/synthesize).

```http
POST https://texttospeech.googleapis.com/v1beta1/text:synthesize
Authorization: Bearer <access token>
Content-Type: application/json

{
  "input": {"ssml": "<speak>Clear <mark name=\"w1\"/>feedback.</speak>"},
  "voice": {"languageCode": "en-US", "name": "en-US-Neural2-F"},
  "audioConfig": {"audioEncoding": "LINEAR16", "sampleRateHertz": 24000, "speakingRate": 1.0},
  "enableTimePointing": ["SSML_MARK"]
}
```

The response contains base64 WAV data in `audioContent` and an array of `{markName, timeSeconds}` in `timepoints`. [Stable v1](https://docs.cloud.google.com/text-to-speech/docs/reference/rest/v1/text/synthesize) only returns audio. The beta markers allow captions and card entrances to follow speech without a separate alignment model. Markers record starts, so the interval to the next marker can include a pause. The first word starts at the clip origin. Count escaped text and [SSML tags](https://docs.cloud.google.com/text-to-speech/docs/ssml) toward the [5,000-byte request limit](https://docs.cloud.google.com/text-to-speech/quotas).

[Google errors](https://google.aip.dev/193) use an error object with code, status, message and optional details. On missing credentials, HTTP failure or missing or invalid markers, the [worker](../../worker/render/voice.py) retries the entire Google speaker group with local Heart. [Video details](../../web/components/VideoDetails.tsx) lists the actual speakers. An [editor audition](../../worker/render/audition.py) returns audio only.

## Verification boundary

A synthetic request in the development environment returned HTTP 403 with `SERVICE_DISABLED`. The [adapter tests](../../worker/tests/test_google_voice.py) exercise the successful response with a fixture. Before rolling out, render a short lesson on the configured worker and verify the reported speaker, marker coverage, pronunciation and cost. The Google voice has not been compared by ear.

export interface RecordedAudioPayload {
  base64: string;
  mimeType: string;
  durationMs: number;
}

export interface AudioRecordingHandle {
  stop: () => Promise<RecordedAudioPayload>;
  cancel: () => void;
}

export function isAudioRecordingSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

function pickSupportedMimeType(): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function cleanBaseMimeType(mime: string): string {
  const base = (mime || 'audio/webm').split(';')[0].trim();
  return base || 'audio/webm';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result || '');
      const comma = dataUrl.indexOf(',');
      resolve(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
    };
    reader.onerror = () => reject(new Error('Falha ao converter áudio.'));
    reader.readAsDataURL(blob);
  });
}

export async function startAudioRecording(): Promise<AudioRecordingHandle> {
  if (!isAudioRecordingSupported()) {
    throw new Error('Gravação de áudio não suportada neste dispositivo/navegador.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const chosenMime = pickSupportedMimeType();
  const recorder = chosenMime
    ? new MediaRecorder(stream, { mimeType: chosenMime })
    : new MediaRecorder(stream);

  const chunks: BlobPart[] = [];
  const startedAt = Date.now();
  let canceled = false;

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const cleanupTracks = () => {
    stream.getTracks().forEach((t) => t.stop());
  };

  recorder.start(250);

  return {
    stop: () =>
      new Promise<RecordedAudioPayload>((resolve, reject) => {
        if (recorder.state === 'inactive') {
          cleanupTracks();
          reject(new Error('Gravação já encerrada.'));
          return;
        }
        recorder.onstop = async () => {
          cleanupTracks();
          if (canceled) {
            reject(new Error('Gravação cancelada.'));
            return;
          }
          try {
            const actualMime = recorder.mimeType || chosenMime || 'audio/webm';
            const blob = new Blob(chunks, { type: actualMime });
            const base64 = await blobToBase64(blob);
            resolve({
              base64,
              mimeType: cleanBaseMimeType(actualMime),
              durationMs: Date.now() - startedAt,
            });
          } catch (err) {
            reject(err);
          }
        };
        recorder.stop();
      }),
    cancel: () => {
      canceled = true;
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      cleanupTracks();
    },
  };
}

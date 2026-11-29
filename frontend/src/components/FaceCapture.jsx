import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { isNativeApp } from '../native/platform';
import { cameraPermission } from '../native/permissions';

const MAX_EDGE = 720;

function snapJpeg(video, quality) {
  const width = video.videoWidth || 640;
  const height = video.videoHeight || 480;
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/jpeg', quality);
  const body = url.split(',')[1] || '';
  if (body.length > 700000 && quality > 0.45) return snapJpeg(video, 0.45);
  return body;
}

async function captureFromUserMedia() {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 720 } },
  });
  const video = document.createElement('video');
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  await video.play();
  await new Promise((resolve) => { setTimeout(resolve, 350); });
  const jpeg = snapJpeg(video, 0.62);
  stream.getTracks().forEach((track) => track.stop());
  if (!jpeg) throw new Error('empty');
  return jpeg;
}

// Front camera. Android opens the Capacitor camera. The website uses getUserMedia.
export default function FaceCapture({ onCapture }) {
  const { t } = useLanguage();
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const native = isNativeApp();

  useEffect(() => {
    if (native) return undefined;
    let stopped = false;
    navigator.mediaDevices?.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
    }).then((stream) => {
      if (stopped) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
    }).catch(() => setError(t('att.cameraDenied')));
    return () => {
      stopped = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [native, t]);

  async function capture() {
    setBusy(true);
    setError('');
    try {
      if (native) {
        const permission = await cameraPermission();
        if (permission === 'denied') throw new Error('denied');
        try {
          const { Camera, CameraResultType, CameraSource, CameraDirection } = await import('@capacitor/camera');
          const photo = await Camera.getPhoto({
            quality: 55,
            width: MAX_EDGE,
            resultType: CameraResultType.Base64,
            source: CameraSource.Camera,
            direction: CameraDirection.Front,
            correctOrientation: true,
            saveToGallery: false,
          });
          if (!photo.base64String) throw new Error('empty');
          onCapture(photo.base64String);
          return;
        } catch (pluginError) {
          if (permission === 'denied') throw pluginError;
          onCapture(await captureFromUserMedia());
          return;
        }
      }
      const video = videoRef.current;
      if (!video || !video.videoWidth) throw new Error('empty');
      const jpeg = snapJpeg(video, 0.62);
      if (!jpeg) throw new Error('empty');
      streamRef.current?.getTracks().forEach((track) => track.stop());
      onCapture(jpeg);
    } catch {
      setError(t('att.cameraDenied'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="face-capture">
      {native ? (
        <p className="muted">{t('att.faceNative')}</p>
      ) : (
        <video ref={videoRef} className="face-video" autoPlay muted playsInline />
      )}
      {error && <p className="alert alert-error">{error}</p>}
      <button type="button" className="b b-primary" disabled={busy} onClick={capture}>
        {t('att.capture')}
      </button>
    </div>
  );
}

import { useRef, useEffect, useCallback } from "react";
import { audioQueue } from "./audioQueue";

/**
 * Hook that creates a Web Audio API AnalyserNode connected to the
 * audioQueue's currently-playing HTMLAudioElement.
 *
 * Returns `getVolume()` — a function that reads frequency data and
 * returns a normalised amplitude value between 0 and 1.
 *
 * Designed to be called inside useFrame for real-time lip sync.
 */
export function useAudioAnalyser() {
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const bufferLengthRef = useRef(0);
  // Track which HTMLAudioElements have already been connected
  // (connecting the same element twice throws an error)
  const connectedElementsRef = useRef<WeakSet<HTMLAudioElement>>(new WeakSet());

  useEffect(() => {
    // Create AudioContext lazily (needs user gesture in Chrome)
    const ctx = new (window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext)();
    audioContextRef.current = ctx;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.8;
    analyserRef.current = analyser;

    bufferLengthRef.current = analyser.frequencyBinCount;

    // --- Resume AudioContext on any user interaction ---
    const resumeAudioContext = () => {
      if (audioContextRef.current?.state === "suspended") {
        audioContextRef.current.resume().catch(console.warn);
      }
    };
    window.addEventListener("click", resumeAudioContext, { passive: true });
    window.addEventListener("keydown", resumeAudioContext, { passive: true });

    // Subscribe to new audio elements from the queue
    audioQueue.setAudioStartCallback((audio: HTMLAudioElement) => {
      if (!audioContextRef.current || !analyserRef.current) return;

      // Also try resuming here just in case
      if (audioContextRef.current.state === "suspended") {
        audioContextRef.current.resume().catch(console.warn);
      }

      // Only connect each element once
      if (connectedElementsRef.current.has(audio)) return;
      connectedElementsRef.current.add(audio);

      try {
        const source = audioContextRef.current.createMediaElementSource(audio);

source.connect(analyserRef.current);
analyserRef.current.connect(audioContextRef.current.destination);
      } catch (e) {
        // Element may already be connected from a different context
        console.warn("Could not connect audio element to analyser:", e);
      }
    });

    return () => {
      audioQueue.setAudioStartCallback(() => {});
      window.removeEventListener("click", resumeAudioContext);
      window.removeEventListener("keydown", resumeAudioContext);
      ctx.close().catch(console.warn);
    };
  }, []);

  /**
   * Returns the current audio amplitude as a value between 0 and 1.
   * Call this inside useFrame for smooth animation.
   */
  const getVolume = useCallback((): number => {
    if (!analyserRef.current || bufferLengthRef.current === 0) return 0;

    const dataArray = new Uint8Array(bufferLengthRef.current);
    analyserRef.current.getByteFrequencyData(dataArray);

    // Calculate average amplitude from the frequency data
    let sum = 0;
    const len = dataArray.length;
    for (let i = 0; i < len; i++) {
      sum += dataArray[i];  
    }

    // Normalise to 0–1 range
    const average = sum / len;
    return Math.min(average / 90, 1);
  }, []);

  return { getVolume };
}
